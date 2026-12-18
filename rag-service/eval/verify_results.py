"""Check benchmark coverage, input hashes and aggregate arithmetic offline."""
import hashlib
import json
import math
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent


def verify(report="latest_run.json"):
    data = json.loads((HERE / "results" / report).read_text())
    questions = HERE / "test_questions.json"
    docs = HERE.parents[1] / "eval_docs"
    for path in [questions, docs / "apollo11.txt", docs / "photosynthesis.txt"]:
        assert data["sha256"][path.name] == hashlib.sha256(path.read_bytes()).hexdigest(), path
    samples = json.loads(questions.read_text())
    rows = data["per_question"]
    assert data["status"] == "complete"
    assert len(samples) == len(rows) == 15
    for ref, row in zip(samples, rows):
        assert (ref["question"], ref["expected_answer"]) == (row["question"], row["ground_truth"])
        assert row["answer"].strip()
    print("PASS input hashes and 15 question/reference pairs")
    factual, negative = rows[:12], rows[12:]
    assert len(factual) == data["answerable"]
    assert all(row["contexts"] for row in factual)
    for key in ("context_precision", "context_recall", "faithfulness", "answer_relevancy"):
        scores = [r["scores"][key] for r in factual]
        low = -1 if key == "answer_relevancy" else 0
        assert all(low <= score <= 1 for score in scores)
        assert data["aggregate"][key]["valid"] == len(scores)
        assert math.isclose(mean(scores), data["aggregate"][key]["mean"])
        print(f"PASS {key}: {mean(scores):.6f} ({len(scores)}/12)")
    assert all("scores" not in row for row in negative)
    assert data["abstentions"] == dict(total=len(negative),
        exact=sum(r["answer"] == r["ground_truth"] for r in negative),
        empty_retrieval=sum(not r["contexts"] for r in negative))
    print("PASS abstention counts", data["abstentions"])


if __name__ == "__main__":
    verify()
    verify("candidate.json")
    verify("intelligence.json")
