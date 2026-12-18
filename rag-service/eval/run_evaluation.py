"""Run the checked-in benchmark with local pgvector and Ollama only."""
import argparse
import hashlib
import json
import math
import os
import secrets
import sys
import time
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from statistics import mean

os.environ.update(RAGAS_DO_NOT_TRACK="true", HF_HUB_OFFLINE="1",
                  HF_DATASETS_OFFLINE="1", LANGCHAIN_TRACING_V2="false")
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import httpx
from datasets import Dataset
from langchain_community.embeddings import OllamaEmbeddings
from ragas import evaluate
from ragas.metrics import answer_relevancy, context_precision, context_recall, faithfulness
from ragas.run_config import RunConfig

from app.core.config import settings
from app.core.db import get_db_connection
from app.core.generation import generate_answer_stream
from app.core.retrieval import retrieve_chunks
from local_judge import LocalJudge

METRICS = [context_precision, context_recall, faithfulness, answer_relevancy]
FALLBACK = "I don't have enough information in your documents to answer that."
EMBED = "nomic-embed-text"


def seed(files):
    """Use a fresh account so unrelated uploads cannot enter the report."""
    email = f"eval-{secrets.token_hex(10)}@example.com"
    with httpx.Client(base_url="http://backend:8080/api/", timeout=60) as client:
        credentials = dict(email=email, password=secrets.token_urlsafe(24), fullName="RAGAS")
        token = client.post("auth/register", json=credentials).raise_for_status().json()["accessToken"]
        client.headers["Authorization"] = f"Bearer {token}"
        for path in files:
            client.post("documents", files={"file": (path.name, path.read_bytes(), "text/plain")}).raise_for_status()
        for _ in range(120):
            docs = client.get("documents").raise_for_status().json()
            states = [doc["uploadStatus"] for doc in docs]
            if "FAILED" in states:
                raise RuntimeError("Document ingestion failed")
            if states == ["READY"] * len(files):
                break
            time.sleep(1)
        else:
            raise TimeoutError("Documents did not become READY")
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT user_id FROM documents WHERE id = %s", (docs[0]["id"],))
            return str(cur.fetchone()[0])
    finally:
        conn.close()


def generate(question, owner):
    chunks = retrieve_chunks(owner, question, settings.RAG_TOP_K, settings.RAG_MAX_DISTANCE)
    tokens = []
    for line in generate_answer_stream(question, chunks):
        event = json.loads(line)
        if event["type"] != "token":
            raise RuntimeError(event.get("message", "Unexpected stream event"))
        tokens.append(event["text"])
    answer = "".join(tokens).strip()
    if not answer:
        raise ValueError("Empty generated answer")
    return answer, [chunk["chunkText"] for chunk in chunks]


def run(limit):
    start = time.monotonic()
    dataset = HERE / "test_questions.json"
    questions = json.loads(dataset.read_text())
    if not questions or any(not row[k].strip() for row in questions for k in ("question", "expected_answer")):
        raise ValueError("Missing question or reference")
    files = [Path("/eval_docs") / name for name in ("apollo11.txt", "photosynthesis.txt")]
    url = settings.OLLAMA_BASE_URL
    tags = httpx.get(url + "/api/tags").raise_for_status().json()["models"]
    models = {m["name"]: m["digest"] for m in tags}
    model = settings.OLLAMA_CHAT_MODEL
    config = RunConfig(timeout=600, max_workers=1, max_retries=2)
    judge = LocalJudge(config)
    embeddings = OllamaEmbeddings(base_url=url, model=EMBED)
    rows = []
    report = dict(started=datetime.now(timezone.utc).isoformat(), status="running",
                  models={k: models[k] for k in (model, EMBED + ":latest")},
                  versions={k: version(k) for k in ("ragas", "datasets", "pyarrow", "numpy", "langchain-community")},
                  sha256={p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in [dataset, *files]},
                  top_k=settings.RAG_TOP_K, max_distance=settings.RAG_MAX_DISTANCE,
                  judge="Same local model, RAGAS prompts with Ollama JSON schemas",
                  per_question=rows)
    report["ranking"] = "cosine + English lexical reranking"
    out = HERE / "results" / ("smoke.json" if limit else
                              "candidate.json" if os.getenv("EVAL_CANDIDATE") == "1" else "latest_run.json")
    out.parent.mkdir(exist_ok=True)

    def save():
        report["elapsed_s"] = round(time.monotonic() - start, 2)
        tmp = out.with_suffix(".tmp")
        tmp.write_text(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n")
        tmp.replace(out)

    owner = seed(files)
    for i, item in enumerate(questions[:limit], 1):
        tick = time.monotonic()
        q, ref = item["question"], item["expected_answer"]
        answer, contexts = generate(q, owner)
        row = dict(question=q, ground_truth=ref, answer=answer, contexts=contexts)
        sample = Dataset.from_list([row]) if contexts and ref != FALLBACK else None
        rows.append(row)
        row["generation_s"] = round(time.monotonic() - tick, 2)
        print(i, q, len(contexts), "chunks", answer[:100])
        save()
        if ref == FALLBACK:
            row["exact_abstention"] = answer == FALLBACK
        elif not contexts:
            row["error"] = "No retrieved evidence"
        else:
            result = evaluate(sample, metrics=METRICS, llm=judge, embeddings=embeddings,
                              run_config=config, raise_exceptions=False)
            row["scores"] = {k: v if math.isfinite(v) else None for k, v in result.scores[0].items()}
            print(row["scores"])
        row["total_s"] = round(time.monotonic() - tick, 2)
        save()

    positive = [r for r in rows if r["ground_truth"] != FALLBACK]
    negative = [r for r in rows if r["ground_truth"] == FALLBACK]
    report["answerable"] = len(positive)
    report["abstentions"] = dict(total=len(negative), exact=sum(r["exact_abstention"] for r in negative),
                                 empty_retrieval=sum(not r["contexts"] for r in negative))
    report["aggregate"] = {}
    report["status"] = "complete"
    for metric in METRICS:
        scores = [r.get("scores", {}).get(metric.name) for r in positive]
        valid = [v for v in scores if v is not None]
        if len(valid) != len(positive):
            report["status"] = "partial"
        report["aggregate"][metric.name] = dict(valid=len(valid), mean=mean(valid) if valid else None)
    save()
    print(report["status"], report["aggregate"], report["abstentions"], report["elapsed_s"])
    if report["status"] == "partial":
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--smoke", action="store_true")
    run(1 if parser.parse_args().smoke else None)
