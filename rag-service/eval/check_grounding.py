"""Additional unanswerable probes, separate from the fixed RAGAS corpus."""
import json
from pathlib import Path

from run_evaluation import FALLBACK, HERE, seed
from app.services.rag_query_service import execute_rag_query

PROBES = [
    "What was the total cost of the Apollo 11 mission?",
    "What was Neil Armstrong's date of birth?",
    "What was the weather at Kennedy Space Center during the Apollo 11 launch?",
    "What is the optimal temperature for photosynthesis?",
    "Which scientist discovered photosynthesis?",
    "How many chloroplasts are in each leaf cell?",
    "What is the current population of Tokyo?",
    "What currency does Canada use?",
]


if __name__ == "__main__":
    owner = seed([Path("/eval_docs") / name for name in ("apollo11.txt", "photosynthesis.txt")])
    rows = []
    for question in PROBES:
        response = execute_rag_query(owner, question)
        ok = response == dict(answer=FALLBACK, hasContext=False, sources=[])
        print("PASS" if ok else "FAIL", question, response["answer"])
        rows.append(dict(question=question, answer=response["answer"],
                         source_count=len(response["sources"]), passed=ok))
    (HERE / "results/grounding_probes.json").write_text(json.dumps(rows, indent=2) + "\n")
    if not all(row["passed"] for row in rows):
        raise SystemExit(1)
