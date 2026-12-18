"""Offline contract tests. All external calls are intercepted."""
import json
import unittest
from unittest.mock import patch

from app.core.config import settings, CLOUDFLARE_MODEL
from app.core.embeddings import EmbeddingError, get_embedding, embed_passages
from app.core.generation import generate_answer, FALLBACK
from app.core.providers import GenerationError


class ProviderTests(unittest.TestCase):
    def setUp(self):
        config = patch.multiple(settings, AI_MODE="cloud", INTERNAL_API_KEY="x" * 32,
                                GROQ_API_KEY="test-groq", CF_API_TOKEN="test-cf", CF_ACCOUNT_ID="a" * 32)
        config.start()
        self.addCleanup(config.stop)
        settings.validate()
        self.chunks = [{"chunkText": "Leave is 24 days per year."}]

    def test_invalid_config(self):
        for field, value in [("AI_MODE", "unknown"), ("GROQ_API_KEY", ""),
                             ("CF_API_TOKEN", ""), ("CF_ACCOUNT_ID", "bad"), ("INTERNAL_API_KEY", "test")]:
            with self.subTest(field=field), patch.object(settings, field, value):
                with self.assertRaises(ValueError):
                    settings.validate()

    @patch("app.core.embeddings.httpx.Client")
    def test_embedding_contract(self, client):
        post = client.return_value.__enter__.return_value.post
        response = post.return_value
        response.json.return_value = {"success": True, "result": {"data": [[0.5] * 768]}}
        self.assertEqual(get_embedding("example"), [0.5] * 768)
        self.assertTrue(post.call_args.args[0].endswith("/ai/run/" + CLOUDFLARE_MODEL))
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer test-cf")
        for bad in [[0.0] * 768, [1] * 384, [float("nan")] * 768, ["foo"] * 768]:
            response.json.return_value["result"]["data"] = [bad]
            with self.assertRaises(EmbeddingError):
                get_embedding("example")
        response.status_code = 429
        with self.assertRaisesRegex(EmbeddingError, "quota"):
            get_embedding("example")

    @patch("app.core.providers.httpx.stream")
    def test_stream_filters_reasoning_and_checks_grounding(self, stream):
        response = stream.return_value.__enter__.return_value
        def delta(content, finish=None):
            return "data: " + json.dumps({"choices": [{"finish_reason": finish,
                "delta": {"reasoning": "private", "content": content}}]})
        for text, expected in [("24 days", "24 days"), ("37 days", FALLBACK), ("UNKNOWN", FALLBACK)]:
            response.iter_lines.return_value = [": ping", delta(text), delta("", "stop"), "data: [DONE]"]
            self.assertEqual(generate_answer("How much leave?", self.chunks), expected)
        self.assertEqual(stream.call_args.kwargs["headers"]["Authorization"], "Bearer test-groq")
        self.assertFalse(stream.call_args.kwargs["json"]["include_reasoning"])
        for lines in [[delta("24")], [delta("", "length")], ["data: invalid"], ["data: [DONE]"]]:
            response.iter_lines.return_value = lines
            with self.assertRaises(GenerationError):
                generate_answer("Leave?", self.chunks)
        response.status_code = 429
        with self.assertRaisesRegex(GenerationError, "quota"):
            generate_answer("Leave?", self.chunks)

    @patch("app.core.providers.httpx.stream")
    def test_no_evidence_no_cloud_generation(self, stream):
        self.assertEqual(generate_answer("Leave?", []), FALLBACK)
        stream.assert_not_called()

    @patch("app.core.embeddings.httpx.Client")
    def test_batches_are_ordered_and_complete(self, client):
        post = client.return_value.__enter__.return_value.post
        response = post.return_value
        response.json.side_effect = [
            {"success": True, "result": {"data": [[i] * 768 for i in batch]}}
            for batch in (range(1,7), [7], [1])]
        vectors = list(embed_passages(list("abcdefg")))
        self.assertEqual([v[0] for v in vectors], list(range(1,8)))
        self.assertEqual(post.call_count, 2)
        with self.assertRaisesRegex(EmbeddingError, "Incomplete"):
            list(embed_passages(["a", "b"]))
