"""Embedding clients for separate 768-dimensional vector spaces."""
import math
import time

import httpx

from app.core.config import settings


class EmbeddingError(Exception):
    """Safe error for callers. Provider payloads may contain document text."""


def get_embedding(text: str) -> list[float]:
    cloud = settings.AI_MODE == "cloud"
    if cloud:
        url = (f"https://api.cloudflare.com/client/v4/accounts/{settings.CF_ACCOUNT_ID}"
               f"/ai/run/{settings.embedding_model}")
        headers = {"Authorization": f"Bearer {settings.CF_API_TOKEN}"}
        body = {"text": [text]}
    else:
        url = settings.OLLAMA_BASE_URL.rstrip("/") + "/api/embeddings"
        headers = {}
        body = {"prompt": text, "model": settings.embedding_model}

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
            vector = result["result"]["data"][0] if cloud else result["embedding"]
            if (not isinstance(vector, list) or len(vector) != 768 or not any(vector)
                    or not all(type(v) in (int, float) and math.isfinite(v) for v in vector)):
                raise EmbeddingError("Invalid embedding vector")
            return vector
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, AttributeError, OverflowError):
        raise EmbeddingError("Embedding service unavailable") from None
