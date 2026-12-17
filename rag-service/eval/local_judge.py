"""Constrain Ollama to the output shapes expected by RAGAS 0.1.7."""
import asyncio

import httpx
from langchain_core.outputs import Generation, LLMResult
from ragas.llms.base import BaseRagasLLM
from ragas.metrics._answer_relevance import AnswerRelevanceClassification
from ragas.metrics._context_precision import ContextPrecisionVerification
from ragas.metrics._context_recall import ContextRecallClassificationAnswers
from ragas.metrics._faithfulness import StatementsAnswers, StatementFaithfulnessAnswers

from app.core.config import settings

# RAGAS prompts end with the name of the field to complete.
OUTPUTS = {
    "verification:": ContextPrecisionVerification,
    "classification:": ContextRecallClassificationAnswers,
    "statements:": StatementsAnswers,
    "answer:": StatementFaithfulnessAnswers,
    "output:": AnswerRelevanceClassification,
}


class LocalJudge(BaseRagasLLM):
    def generate_text(self, prompt, n=1, temperature=None, stop=None, callbacks=None):
        text = prompt.to_string().strip()
        output = OUTPUTS[text.splitlines()[-1].strip()]
        schema = output.schema()
        for obj in [schema, *schema.get("definitions", {}).values()]:
            for prop in obj.get("properties", {}).values():
                if prop["type"] == "integer":
                    prop["enum"] = [0, 1]
        generations = []
        with httpx.Client(timeout=180) as client:
            for seed in range(n):
                response = client.post(settings.OLLAMA_BASE_URL + "/api/chat", json={
                    "model": settings.OLLAMA_CHAT_MODEL,
                    "messages": [{"role": "user", "content": text}],
                    "format": schema, "stream": False,
                    "options": {"num_ctx": 4096, "num_predict": 1024, "seed": seed,
                                "temperature": self.get_temperature(n)},
                }).raise_for_status().json()
                if response.get("done_reason") == "length":
                    raise ValueError("Judge output truncated")
                content = response["message"]["content"]
                output.parse_raw(content)
                generations.append(Generation(text=content))
        return LLMResult(generations=[generations])

    async def agenerate_text(self, *args, **kwargs):
        return await asyncio.to_thread(self.generate_text, *args, **kwargs)
