# Secure setup for the public sample demo

The [sample service](https://enterprise-knowledge-assistant-ylhe.onrender.com) runs separately from the local stack. The [first hosted browser run](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/runs/50058768344) passed on 17 December 2026. The four preset questions exercise the demo only. They do not establish a hosted RAGAS score. See the [release gates](DELIVERY.md).

## Verify a hosted release

Run **Hosted demo check** manually in GitHub Actions. For an idle-start rehearsal select **cold_start**, close the demo and avoid requests for 20 minutes. An idle interval alone cannot prove the host suspended. Inspect the Render startup events and workflow timestamps together. The workflow uses a GitHub runner and requires no local service or provider keys.

A successful run consumes four accepted questions. Leave a full minute between runs and check the daily allowance before repeating. To reproduce from the frontend directory with dependencies installed, run `node tests/demo.mjs --hosted`. For offline assertion tests use `node --test tests/handbook.test.mjs`.

When Render assigns a suffix, set CORS_ALLOWED_ORIGINS to the exact HTTPS URL. Reload Environment, verify the stored origin, then deploy. A successful GET can still be followed by a 403 on browser POST. The hosted test exercises both.

## Local rehearsal

Run from the repository root with Docker Desktop, native Ollama serving phi3:mini and nomic-embed-text, and the existing frontend test dependencies including Puppeteer. The trial uses its own PostgreSQL container and binds only to loopback. Keep the temporary password in the same shell for the commands below.

```sh
export DEMO_DB_PASSWORD="$(openssl rand -hex 24)"
docker build -f infra/demo/Dockerfile -t eka-demo:local .
docker run --rm --network none -v "$PWD/rag-service/tests:/tests:ro" eka-demo:local python -B -m unittest discover -s /tests
docker compose -p eka-trial -f infra/demo/compose.yml up -d
curl --retry 20 --retry-all-errors --retry-delay 2 -fsS http://localhost:10000/api/demo
node frontend/tests/demo.mjs
```

Open [the trial](http://localhost:10000) when ready is true. The automated test uses four requests across two sessions. Allow at least one minute before running it again. The demo permits three requests per browser session, four per minute across the sample owner, and 80 reserved attempts per UTC day in PostgreSQL. The session limit resets with a fresh cookie or app restart. The daily budget survives restarts. A request can reserve budget before a downstream error or minute-limit rejection. It does not cap provider token usage, startup indexing, or other applications sharing the same account.

```sh
docker compose -p eka-trial -f infra/demo/compose.yml down
unset DEMO_DB_PASSWORD
```

This stops the trial without deleting volumes. The ordinary root Compose stack remains the private local application. Never use its production Compose file to expose this sample.

## Recreate the hosted demo

1. Check [Render Free](https://render.com/docs/free), [Neon Free](https://neon.com/pricing), [Groq free limits](https://console.groq.com/docs/rate-limits) and [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/) in the actual accounts. Use dedicated free projects with no paid plan, credits dependency, auto-upgrade or billing method. Stop if any step requires payment. Free Render instances sleep and share workspace hours. Include cold starts in testing.
2. Create an empty Neon database solely for synthetic documents. Use the direct host from Connect, port 5432 and a role scoped to this database with permission to run Flyway and enable [vector](https://neon.com/docs/extensions/pgvector). Never point this deployment at the private application database. Cloud mode enables certificate and hostname verification in Java and Python. Investigate trust failures instead of disabling TLS.
3. Create a dedicated Groq project key. Enable [zero data retention](https://console.groq.com/docs/your-data) and check access to [GPT-OSS 20B](https://console.groq.com/docs/model/openai/gpt-oss-20b). Create a [Cloudflare Workers AI token](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) scoped to the demo account using the Workers AI template. Verify access to [BGE Base](https://developers.cloudflare.com/workers-ai/models/bge-base-en-v1.5/). Keep credentials in a password manager. Do not paste secrets into chat, source files, URLs, shell history, screenshots or browser variables.
4. After review, publish the approved revision to the deployment repository. Create one [Docker web service](https://render.com/docs/docker) on Render Free, repository root as context, Dockerfile path `infra/demo/Dockerfile`, health path `/api/health`, default image command, no disks or additional services. Disable automatic deployment for the trial. Configure the following through the hosting dashboard. Render can pass variables as Docker build arguments. Never add secret ARG instructions, echo the environment or run untrusted build scripts against production keys.

| Variable | Value |
|---|---|
| AI_MODE | cloud |
| DB_HOST | Direct Neon hostname only, without scheme or password |
| DB_PORT | 5432 |
| DB_NAME | Dedicated demo database name |
| DB_USERNAME | Dedicated role |
| DB_PASSWORD | Secret database password |
| GROQ_API_KEY | Secret project key |
| CF_ACCOUNT_ID | Cloudflare account ID, 32 hexadecimal characters |
| CF_API_TOKEN | Secret account-scoped Workers AI token |
| CORS_ALLOWED_ORIGINS | Exact HTTPS origin of the service, no trailing slash |
| RAG_MAX_DISTANCE | Provisional 0.40 until calibrated against BGE |

The host supplies PORT. The supervisor generates ephemeral internal and JWT secrets and passes provider credentials only to FastAPI. Never prefix credentials with VITE_. Leave WORKSPACE_INVITE_HASH unset for a handbook-only deployment. Caddy routes the optional beta through /workspace/api. Spring and FastAPI listen on loopback. The sample index is rebuilt from the bundled policy text if absent. The public database must contain only synthetic data.

## Acceptance and rollback

- Check /api/health for UP and /api/demo for ready=true. Temporary 502 responses are possible during boot. A green liveness probe does not prove that ingestion or inference works. If indexing fails, inspect sanitized logs, correct the credentials and restart once. Avoid repeated restarts against an exhausted allowance.
- Check TLS, the exact origin, browser cookies, mobile rendering and SSE on the hosted URL. Test with the Mac off. Expect 24 days, 800 rupees, finance director and an uncited refusal on the unrelated question. Use a second session for the fourth question. Confirm /api/documents, /api/auth/login and /internal/query are inaccessible.
- Check Cloudflare and Groq usage independently. Keep a free-only project. Stop requests on quota failures. Never use a paid fallback. The demo accepts preset IDs and typed questions of 3–180 characters with explicit consent. Both use the synthetic sample owner and share the same budget. Cloudflare and Groq may process typed questions and synthetic policy text. The application saves no guest chat history. This does not guarantee provider-side deletion. Do not submit confidential data. Review provider data policies and client consent before any scope expansion.
- Test missing keys, HTTP 429, malformed output, cold starts, concurrent visitors and database reconnection. Verify no guest Q&A rows. Record actual numbers before making availability claims. This demo uses top K 1 for short policies. The hosted workspace shares top K 1. Local private uploads default to top K 5. Existing Phase 12 RAGAS scores apply to Ollama only. Never compare BGE against stored Nomic vectors. Use an isolated reindexed corpus and separate results for the hosted benchmark.
- On failure suspend the service. Revoke exposed credentials immediately, replace them in the dashboard, review usage and redeploy only the last reviewed demo image. Keep the database separate. Disable public traffic during a schema rollback and test restoration on a separate copy first. Do not run the personal application as a substitute.

## Invitation-only workspace

Use trusted testers and synthetic data only. Generate a random 32-byte invitation in a password manager. Set WORKSPACE_INVITE_HASH on Render to the lowercase SHA-256 hex digest of the invitation text without a trailing newline. Redeploy, then visit /workspace/register. Keep the original code private. Rotating the digest limits new registrations. Removing it and redeploying closes the workspace, including access for existing users. Delete test accounts before disabling it.

Neon stores original files, extracted content and history. Cloudflare processes text for embeddings and Groq receives questions and selected passages. There is no end-to-end encryption or password recovery. Restarts can require signing in again. The service checks hourly while running for originals at least seven days old. Sleeping can delay cleanup. Document deletion removes cited answers. Other history and accounts remain until deleted. Provider logs and backups have separate retention.

Use files under 1 MiB and at most 20 pages. The pilot allows five files per user and 48 overall. Shared daily budgets limit registrations, ingestion and questions. If exhausted, wait for the next UTC window. Do not enable paid overages.
