"""Embedding clients for separate 768-dimensional vector spaces."""
import math
import time

import httpx

from app.core.config import settings


class EmbeddingError(Exception):
    """Safe error for callers. Provider payloads may contain document text."""


def get_embedding(text: str) -> list[float]:
    return _request([text])[0]


def embed_passages(texts):
    """Batch only the hosted model, preserving the local one-prompt contract."""
    size = 6 if settings.AI_MODE == "cloud" else 1
    for start in range(0, len(texts), size):
        yield from _request(texts[start:start + size])


def _request(texts):
    cloud = settings.AI_MODE == "cloud"
    if cloud:
        url = (f"https://api.cloudflare.com/client/v4/accounts/{settings.CF_ACCOUNT_ID}"
               f"/ai/run/{settings.embedding_model}")
        headers = {"Authorization": f"Bearer {settings.CF_API_TOKEN}"}
        body = {"text": texts}
    else:
        url = settings.OLLAMA_BASE_URL.rstrip("/") + "/api/embeddings"
        headers = {}
        body = {"prompt": texts[0], "model": settings.embedding_model}

    try:
        with httpx.Client(timeout=25 if cloud else 300) as client:
            for attempt in range(2 if cloud else 1):
                try:
                    response = client.post(url, json=body, headers=headers)
                except httpx.TransportError:
                    if not cloud or attempt:
                        raise
                else:
                    if not cloud or attempt or response.status_code not in (408, 500, 502, 503, 504):
                        break
                time.sleep(1)
            if response.status_code == 429:
                raise EmbeddingError("Embedding quota reached. Try again later.")
            response.raise_for_status()
            result = response.json()
            if cloud and result.get("success") is not True:
                raise EmbeddingError("Embedding request rejected")
            vectors = result["result"]["data"] if cloud else [result["embedding"]]
            if not isinstance(vectors, list) or len(vectors) != len(texts):
                raise EmbeddingError("Incomplete embedding batch")
            for vector in vectors:
                if (not isinstance(vector, list) or len(vector) != 768 or not any(vector)
                        or not all(type(v) in (int, float) and math.isfinite(v) for v in vector)):
                    raise EmbeddingError("Invalid embedding vector")
            return vectors
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, AttributeError, OverflowError):
        raise EmbeddingError("Embedding service unavailable") from None
