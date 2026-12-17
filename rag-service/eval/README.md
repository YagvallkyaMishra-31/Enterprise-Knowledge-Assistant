# Local RAGAS benchmark

Run from the repository root with Docker Desktop, the project’s development .env and host Ollama serving phi3:mini and nomic-embed-text. Stop any other stack using ports 5432, 8000 or 8080. Use a separate Compose project because each run registers a test account and uploads the two sample documents.

```sh
docker compose -p phase12 up -d --build
curl -fsS http://localhost:8080/api/health
curl -fsS http://localhost:8000/health

run_local_evaluation() {
  docker compose -p phase12 run --rm --no-deps \
    -v "$PWD/rag-service/eval:/app/eval" \
    -v "$PWD/eval_docs:/eval_docs:ro" \
    rag-service python -Bu eval/run_evaluation.py "$@"
}
run_local_evaluation --smoke
run_local_evaluation
docker compose -p phase12 down
```

Wait for both health probes to succeed before starting the smoke test. The final command stops the stack and retains its volumes. Each run uses a fresh account. No account credentials are included in the report.

## Reading the report

The smoke test uses the first question and writes results/smoke.json. The full run replaces [results/latest_run.json](results/latest_run.json) and checkpoints each question. See the status field before quoting any numbers. An interrupted run can remain marked running. A partial run exits with a failure status and reports the number of finite scores per metric.

The [15 questions](test_questions.json) cover two short documents, Apollo 11 and photosynthesis. The runner calls the application’s retrieval and streaming generation functions directly. It sends the full retrieved text to RAGAS, independent of the shorter citation previews displayed in the UI.

For the 12 factual references, RAGAS 0.1.7 computes context precision, context recall, faithfulness and answer relevancy. The local judge uses RAGAS prompts and their expected JSON schemas. Ollama returns structured judgments and RAGAS performs the scoring. Answer relevancy uses three generated questions and local embeddings. Means exclude missing scores. A missing context for a factual question is explicitly flagged.

The other three references ask for abstention. They are excluded from the four means. Check both the exact fallback count and the empty-retrieval count. A differently worded refusal may be appropriate even if it fails exact matching. Read each answer to identify unsupported claims.

The same small model generates and judges the answers. This can bias the scores. The test set is small, generation can vary across runs, and these results cannot establish enterprise accuracy or guarantee that every claim is supported. The lightweight keyword script is separate from RAGAS.

To check the saved benchmark independently, run `python3 rag-service/eval/verify_results.py` from the repository root. It verifies the input hashes, reference order, metric coverage, means and abstention counts without invoking a model.

## Baseline from 17 December 2026

The 306.8-second run produced 48 finite scores. The 12 factual questions averaged 0.965278 for context precision, 1.000000 for context recall, 1.000000 for faithfulness and 0.794519 for answer relevancy.

Manual review found important exceptions.

- Question 10 received 1.0 faithfulness despite inventing environmental.txt in the generated prose. The model copied context formatting and continued into an unrelated question. The source name was absent from the retrieved passages.
- Nine of the 12 factual queries retrieved text from both documents. Ranking the relevant passage first can still yield high context precision.
- All three unanswerable queries retrieved passages, so none triggered the empty-context fallback. Questions 13 and 14 supplied outside knowledge about Paris and the Earth–Sun distance. Question 15 appropriately declined in different words. That is one appropriate abstention in three by manual review and zero exact fallback matches.

These observations apply to the baseline and should be reviewed again after rerunning. Prioritize a held-out set of unanswerable questions, retrieval threshold calibration and independent checks of generated claims before treating these scores as evidence of grounding.
