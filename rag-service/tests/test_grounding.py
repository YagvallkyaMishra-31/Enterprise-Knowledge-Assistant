import json
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.generation import FALLBACK, generate_answer, generate_answer_stream, grounded_text, supported
from app.main import app

CHUNKS = [{"chunkText": "The first launch was in May 2024."}]


class GroundingTests(unittest.TestCase):
    def test_cross_passage_number_and_negation(self):
        evidence = "Elm allows 18 days. Northwind allows 24 days."
        self.assertFalse(supported("Elm allows 24 days.", evidence))
        self.assertTrue(supported("Elm allows 18 days.", evidence))
        self.assertFalse(supported("Refunds are permitted.", "Refunds are not permitted."))
        self.assertFalse(supported("Refunds are not permitted.", "Refunds are permitted."))

    def test_omit_unsubstantiated_year_without_changing_date_or_time(self):
        question = "When did it open?"
        evidence = "It opened on March 4 at 09:30 UTC. It closed in 2023."
        answer = "March 4, 2023, at 09:30 UTC"
        self.assertEqual(grounded_text(answer, evidence, question), "March 4 at 09:30 UTC")
        self.assertIsNone(grounded_text(answer, evidence.replace("09:30", "11:30"), question))
        self.assertIsNone(grounded_text(answer, evidence.replace("March 4", "March 4, 2021"), question))
        self.assertIsNone(grounded_text(answer, evidence, "How much?"))
        self.assertIsNone(grounded_text(answer, "It did not open on March 4 at 09:30 UTC.", question))

    def test_identifiers_and_missing_names(self):
        self.assertTrue(supported("Emerald-42", "The access code is Emerald-42."))
        self.assertFalse(supported("Paris is the capital of France.", "The capital of France is unknown."))

    @patch("app.core.providers.httpx.stream")
    def test_no_evidence_skips_ollama(self, stream):
        self.assertEqual(generate_answer("When?", []), FALLBACK)
        self.assertEqual(json.loads(next(generate_answer_stream("When?", [])))["text"], FALLBACK)
        stream.assert_not_called()

    @patch("app.core.providers.httpx.stream")
    def test_unverified_content_never_streams(self, stream):
        response = stream.return_value.__enter__.return_value
        for text, expected in [
            ("UNKNOWN", FALLBACK),
            ("The first launch was in May 2030.", FALLBACK),
            ("May 2024.\nSource: invented.txt", "May 2024."),
            ("The first launch was in May 2024.", "The first launch was in May 2024."),
        ]:
            with self.subTest(text=text):
                response.iter_lines.return_value = [
                    json.dumps({"message": {"content": text[:4]}}),
                    json.dumps({"message": {"content": text[4:]}, "done": True})]
                events = [json.loads(line) for line in generate_answer_stream("When?", CHUNKS)]
                self.assertEqual("".join(e["text"] for e in events), expected)

    @patch("app.api.internal.retrieve_chunks", return_value=CHUNKS)
    @patch("app.services.rag_query_service.retrieve_chunks", return_value=CHUNKS)
    @patch("app.core.providers.httpx.stream")
    def test_related_but_insufficient_evidence(self, stream, *_):
        response = stream.return_value.__enter__.return_value
        response.iter_lines.return_value = [
            json.dumps({"message": {"content": "UNKNOWN"}, "done": True})]
        options = dict(headers={"X-Internal-Api-Key": settings.INTERNAL_API_KEY},
                       json={"userId": "test", "question": "Who launched it?"})
        with TestClient(app) as client:
            result = client.post("/internal/query", **options).raise_for_status().json()
            self.assertEqual(result, dict(answer=FALLBACK, hasContext=False, sources=[]))
            lines = client.post("/internal/query-stream", **options).raise_for_status().text
            events = [json.loads(line) for line in lines.splitlines()]
            self.assertEqual(events, [dict(type="sources", sources=[]),
                                      dict(type="token", text=FALLBACK), dict(type="done")])
            response.iter_lines.return_value = []
            with self.assertLogs("app.core.generation", level="ERROR"):
                lines = client.post("/internal/query-stream", **options).raise_for_status().text
            self.assertEqual([json.loads(line)["type"] for line in lines.splitlines()], ["error"])
