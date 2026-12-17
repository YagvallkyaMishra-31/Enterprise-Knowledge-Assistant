"""Expose only answer text to the shared grounding pipeline."""
import json

import httpx

from app.core.config import GROQ_MODEL, settings


class GenerationError(Exception):
    """Safe for transmission to an API client."""


def _groq(lines):
    stopped = False
    for line in lines:
        if not line or line.startswith(":"):
            continue
        if not line.startswith("data:"):
            raise GenerationError("Invalid provider event")
        payload = line[5:].strip()
        if payload == "[DONE]":
            if stopped:
                return
            break
        data = json.loads(payload)
        if "error" in data:
            raise GenerationError("Generation failed")
        if not data["choices"]:
            continue
        choice = data["choices"][0]
        text = choice["delta"].get("content")
        if text:
            yield text
        if choice.get("finish_reason"):
            if choice["finish_reason"] != "stop":
                raise GenerationError("Incomplete model response")
            stopped = True
    raise GenerationError("Incomplete provider stream")


def _ollama(lines):
    for line in lines:
        if not line:
            continue
        event = json.loads(line)
        if "error" in event:
            raise GenerationError("Ollama reported an error")
        yield event["message"]["content"]
        if event.get("done"):
            if event.get("done_reason") == "length":
                raise GenerationError("Ollama output truncated")
            return
    raise GenerationError("Incomplete Ollama stream")


def stream_text(messages):
    headers = {}
    body = {"messages": messages, "stream": True}
    if settings.AI_MODE == "cloud":
        url = "https://api.groq.com/openai/v1/chat/completions"
        headers["Authorization"] = f"Bearer {settings.GROQ_API_KEY}"
        body.update(model=GROQ_MODEL, temperature=0, max_completion_tokens=512,
                    reasoning_effort="low", include_reasoning=False)
        parse = _groq
    else:
        url = settings.OLLAMA_BASE_URL.rstrip("/") + "/api/chat"
        body.update(model=settings.OLLAMA_CHAT_MODEL, options={
            "temperature": 0, "num_predict": 128,
            "stop": ["\nSource:", "\nQuestion:", "\nContext Information:", "\n---"]})
        parse = _ollama

    try:
        with httpx.stream("POST", url, json=body, headers=headers,
                          timeout=45 if settings.AI_MODE == "cloud" else 120) as response:
            if response.status_code == 429:
                raise GenerationError("Generation quota reached. Try again later.")
            response.raise_for_status()
            for text in parse(response.iter_lines()):
                if not isinstance(text, str):
                    raise GenerationError("Invalid text event")
                yield text
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        raise GenerationError("Generation service unavailable") from None
