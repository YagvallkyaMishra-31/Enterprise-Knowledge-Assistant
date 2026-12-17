"""From rag-service: docker compose exec -T rag-service python - -v < tests/test_citations.py"""
import json
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.services.rag_query_service import format_sources


class CitationTests(unittest.TestCase):
    def test_excerpt_boundaries_and_field_allowlist(self):
        for size in (0, 149, 150, 151, 800):
            with self.subTest(size=size):
                text = "🌱" * size
                metadata = dict(documentId="doc", filename="notes.pdf",
                                chunkIndex=0, pageNumber=3, distance=0.2)
                chunk = dict(metadata, chunkText=text, private="hidden")
                expected = text[:150] + ("…" if size > 150 else "")
                self.assertEqual(format_sources([chunk]), [dict(metadata, chunkText=expected)])
                self.assertEqual(chunk["chunkText"], text)

    @patch("app.api.internal.retrieve_chunks", return_value=[])
    @patch("app.services.rag_query_service.retrieve_chunks", return_value=[])
    def test_empty_retrieval_has_no_citations(self, *_):
        with TestClient(app) as client:
            options = dict(headers={"X-Internal-Api-Key": settings.INTERNAL_API_KEY},
                           json={"userId": "test", "question": "Missing?"})
            result = client.post("/internal/query", **options).raise_for_status().json()
            self.assertFalse(result["hasContext"])
            self.assertEqual(result["sources"], [])
            stream = client.post("/internal/query-stream", **options).raise_for_status()
            self.assertEqual(json.loads(stream.text.splitlines()[0])["sources"], [])

    def test_both_routes_return_the_same_citation(self):
        chunk = dict(documentId="id", filename="Q&A.txt", chunkIndex=1,
                     pageNumber=None, distance=0.1, chunkText="A quoted passage.")
        options = dict(headers={"X-Internal-Api-Key": settings.INTERNAL_API_KEY},
                       json={"userId": "test", "question": "What passage?"})
        with (
            TestClient(app) as client,
            patch("app.api.internal.retrieve_chunks", return_value=[chunk]),
            patch("app.services.rag_query_service.retrieve_chunks", return_value=[chunk]),
            patch("app.services.rag_query_service.generate_answer", return_value="Answer"),
            patch("app.api.internal.generate_answer_stream", return_value=[json.dumps({"type": "token", "text": "Answer"})]),
        ):
            result = client.post("/internal/query", **options).raise_for_status().json()
            stream = client.post("/internal/query-stream", **options).raise_for_status()
            self.assertEqual(result["sources"], [chunk])
            self.assertEqual(json.loads(stream.text.splitlines()[0]),
                             {"type": "sources", "sources": [chunk]})


if __name__ == "__main__":
    unittest.main()
