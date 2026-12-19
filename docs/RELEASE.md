# Knowledge Assistant 1.0 release candidate

The [public handbook](https://enterprise-knowledge-assistant-ylhe.onrender.com/) uses fictional content. The [workspace](https://enterprise-knowledge-assistant-ylhe.onrender.com/workspace/register) is for non-sensitive samples. Do not upload client, employee or regulated data. There is no uptime or recovery guarantee.

## Product walkthrough

1. Choose the leave example in the public handbook. Follow the citation to the policy. Asking about France should produce a refusal.
2. Register, consent to processing and sign in. Select **Upload sample policy**. When its status becomes Ready, select **Ask a question** and **New conversation**.
3. Ask “How many days of paid leave do employees receive each year?” Check that the answer and cited text both say 24 days. Mark the answer Helpful.
4. Add another text file containing “Elm employees receive 18 days of paid leave each year.” Use **Add to collection** to group both files under Benefits. Collections filter the library. They are not access-control boundaries.
5. In **Chat options**, select the first file and choose the second under **Compare with**. Repeat the question. The app returns one qualifying excerpt per file in selection order, or declines if either file lacks evidence. Private excerpts select up to 150 consecutive characters near question and answer terms. An ellipsis indicates omitted text. Compare the passages directly before relying on them.
6. Select only Elm. Ask about paid leave again. Enable **Include up to 3 recent questions for context** to reuse the first 100 characters of each recent question in the conversation. Earlier answers are not reused as evidence.
7. Rename the conversation, search by title and export as plain text. Exports include cited snippets and remain on the device after deletion. Deleting a conversation removes its answers and ratings. Deleting a hosted file removes saved answers citing that file. Use **View usage** to check daily request counts.

## Document tools

Drop one file into Documents or use **Upload file**. Hosted limits are 1 MiB, five files, 20 PDF pages or Office sheets/slides, 24,000 extracted characters and 24 passages per upload. DOCX imports paragraphs. XLSX reads cell coordinates and saved values without running formulas. PPTX uses slide XML part numbers. Check originals for hidden content, formatting, slide order, charts, dates and formulas before relying on extracted text. Use simple fictional files.

Choose **Scan PDF** for English image-only PDFs up to five pages. The browser downloads the OCR engine and language data from this app. It uploads recognized text with page labels. The scan itself stays on the device. Check OCR for errors. For ordinary hosted PDFs, **View page** opens the original beside the chat. Matching spans are highlighted when text alignment allows. Zoom in or use **Fit page**. A PDF excerpt identifies a retrieved passage and may cover only part of the evidence.

Open a new conversation, select one ready document and choose a suggestion. **Summarize it** extracts representative excerpts. **Key insights** attempts a model-generated overview checked against those excerpts, with excerpts alone as fallback. **Action items** looks for explicit English obligations and can miss implicit tasks. **Suggest questions** generates prompts from source terms. Hindi shortcuts include सारांश, मुख्य बातें and कार्य सूची. Source text remains in its original language. **Ask again** uses the current selection and consumes another request. Passage counts describe evidence volume, not accuracy.

Use Cmd/Ctrl K to navigate or switch theme. The theme preference stays on this device. **View usage** shows personal request counts. **Expire within 24h** shortens an owned file's deadline. Cleanup runs hourly while awake, so removal may occur later. Delete manually for immediate removal.

## Architecture and trust boundaries

```mermaid
flowchart LR
  Visitor[Browser] -->|HTTPS| Edge[Caddy and React]
  Edge -->|Allowed API routes| API[Spring Boot]
  API -->|Owner and session checks| DB[(PostgreSQL and pgvector)]
  API -->|Internal key| AI[FastAPI]
  AI -->|Owner, model and ready status| DB
  AI -->|Hosted embeddings| CF[Cloudflare]
  AI -->|Hosted generation| Groq
  AI -->|Local mode only| Ollama
  API -. optional .-> Mail[SMTP with STARTTLS]
```

Public questions use a fixed sample identity. Authenticated questions derive the owner from the signed session. Guest requests cannot select private files. PostgreSQL filters by owner, embedding model, ready status, optional document IDs and cosine distance. Within that set, English text ranking subtracts up to 0.25 from cosine distance. This is lexical reranking of vector candidates, with no extra model call. Hosted private questions consider up to three passages. The public handbook keeps one. Citations identify retrieved evidence, not a proof of every generated claim. A small instruction-override filter is a defense in depth measure. It can miss paraphrases or drop legitimate text.

## API reference

Use the prefix `/workspace/api` on Render and `/api` in the local private stack. Send JSON and a bearer access token for protected routes. File uploads use multipart form field `file`. Never put a token in a URL. Public handbook endpoints always use `/api`.

| Method and path | Input or behavior |
|---|---|
| GET /health | Initial hosted readiness, then application liveness |
| GET /demo | Public questions, passages, workspace availability and remaining session quota |
| POST /demo/ask/{index} or /demo/ask | Public preset or question with consent, returns SSE |
| POST /auth/register | email, fullName, password, hosted consent and optional verification code |
| POST /auth/login | email and password, returns accessToken, refreshToken and expiresIn in ms |
| POST /auth/refresh or /auth/logout | refreshToken, rotate once or revoke |
| GET, POST, PUT /workspace/email | Signed-in email status, send a code, confirm the code for that same account |
| GET /workspace/security | Recovery key creation and last password reset times |
| POST or DELETE /workspace/security/key | Issue with current password or revoke a single-use key |
| DELETE /workspace/security/sessions | Revoke all access and refresh sessions |
| GET /workspace/export | Owner-only JSON profile, metadata, sessions and answers |
| GET /workspace/library | Pinned chats and saved questions |
| PUT /workspace/answers/{id}/bookmark or /workspace/sessions/{id}/pin | Owner-only selection |
| GET /auth/mail | Whether email codes are enabled |
| POST /auth/mail | email and purpose, either register or reset |
| POST /auth/reset | email, new password and single-use verified email code or previously enrolled recovery key |
| GET or POST /documents | List owned files or upload one |
| GET or DELETE /documents/{id} | Read status or delete the file |
| POST /documents/{id}/retry | Retry an eligible failed or stale upload |
| GET or POST /chat/sessions | List chats or create one with optional title |
| GET /chat/sessions/{id}/messages | Saved exchanges with sources and helpful rating |
| POST /chat/sessions/{id}/ask | question, zero to two documentIds and optional followUp boolean |
| PUT or DELETE /workspace/sessions/{id} | Set title up to 120 characters or delete owned chat |
| GET /workspace/documents/{id}/pdf | Ready database-backed PDF belonging to the caller, no-store |
| PUT /workspace/documents/{id}/retention | Shorten deletion deadline to at most 24 hours from now |
| PUT /workspace/documents/{id}/collection | name up to 60 characters, empty string clears |
| PUT /workspace/answers/{id} | helpful boolean |
| GET /workspace/usage | Personal usage and retained answer counts |
| GET /workspace/operations | Operator-only aggregate diagnostics |
| DELETE /account | Remove the authenticated hosted beta account |

The streaming endpoint sends sources, token events and done with the saved answerId, or an error. Treat missing done as failure. HTTP 401 requires authentication, 403 denies access, 404 hides unavailable objects, 409 denotes a conflict, and 429 indicates a usage limit. A new sign-in can invalidate other refresh tokens. The browser holds tokens in memory and rotates while active. Reloading or a server restart can require signing in again.

## Operations

Use server environment variables only. Keep credentials outside the repository, frontend bundle and logs.

- Set WORKSPACE_ENABLED=true for hosted signup. Leave it unset for a handbook-only deployment.
- The optional operator is a single trusted existing account UUID configured with WORKSPACE_ADMIN_ID. Verify ownership independently before granting this role. Never select the first signup automatically. No operator is granted by default. The operator can read aggregate statistics, never other users’ content through this role.
- The application records counts and p50/p95 for up to 512 recent MVC requests in memory. Counts reset on restart. The health endpoint is excluded. Requests rejected before MVC and failures inside an HTTP 200 stream may not appear. Use Render service logs for process failures. There is no external alert subscription.
- Daily UTC caps per account are 12 questions, 6 upload or retry requests and 12 new chats. Shared caps are 40 questions, 20 file requests, 50 new chats and 10 successful registrations. The first registration after upgrading seeds the daily count from existing accounts created since UTC midnight. Later deletions do not refund slots. Authentication attempts remain capped at 15 per UTC minute. Four private questions per UTC minute are shared. Requests can count even when downstream processing fails. Check provider dashboards separately for actual provider headroom.
- Only enable email with a confirmed free sender, user consent and tested delivery. On Render configure WORKSPACE_MAIL_FROM and WORKSPACE_BREVO_KEY together for HTTPS. Leave both unset during the sample pilot. On networks supporting SMTP, configure WORKSPACE_MAIL_FROM and SPRING_MAIL_HOST, SPRING_MAIL_PORT, SPRING_MAIL_USERNAME and SPRING_MAIL_PASSWORD together instead. The SMTP client requires authenticated STARTTLS and hostname validation. Registration then requires a single-use email code. Email reset is restricted to verified addresses. Existing unverified accounts do not acquire recovery rights automatically. Sign in with the existing password, open Account security, send a code and verify the saved address. Users who already lost their password before verifying cannot recover by email. See [pilot operations](PILOT.md) for key recovery.
- Keep paid overages disabled. The app has no paid fallback. Suspend signup by disabling the workspace if necessary, understanding that this also blocks existing workspace users.

## Release and recovery

Run `bash infra/release-check.sh` with Docker, local Ollama, a free port 10000 and installed frontend dependencies. It uses a disposable database, two synthetic owners, four comparison and isolation requests, the public browser tests and the mobile workspace test. Use `PUPPETEER_EXECUTABLE_PATH` for an installed Chrome binary if necessary. Run `bash infra/test-workspace-restart.sh --restore` separately. See [release checks](RELEASE_CHECKS.md).

GitHub CI runs Maven, Python, benchmark arithmetic, npm audit, lint, tests and the production build. Render is configured for deployment after checks on main. The combined service only returns initial HTTP 200 on /api/health after the sample passages are ready. Run the Hosted demo check on GitHub after deployment and `node frontend/tests/workspace.mjs --hosted` for a disposable workspace. These consume free quotas. No synthetic keep-alive traffic is scheduled.

If a release fails after promotion, stop further deployments and use Render’s previous successful deploy. The pre-candidate application is commit 7f640bb. Preserve additive migrations V8 and V9 and do not reset the database. Check compatibility on a disposable copy before reverting any schema. Confirm readiness, consent rejection, owner isolation, a cited answer and cleanup. A recovery from application failure is distinct from data loss. For data loss, stop writes, restore a verified backup into an isolated database, check counts, owners, embeddings and a cited answer before repointing the service. Hosted backup availability and full disaster recovery have not been verified.

## Benchmark and limitations

The [baseline](../rag-service/eval/results/latest_run.json) and [candidate](../rag-service/eval/results/candidate.json) used the same local Ollama model digests and 15 questions. Twelve factual cases were scored, and three tested refusal. Run `python3 rag-service/eval/verify_results.py` to check both reports. To generate another candidate follow the [local evaluation instructions](../rag-service/eval/README.md) with EVAL_CANDIDATE=1 inside the evaluator container.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Context precision | 0.9653 | 0.9653 |
| Context recall | 1.0000 | 1.0000 |
| Faithfulness | 1.0000 | 1.0000 |
| Answer relevancy | 0.7677 | 0.7677 |
| Exact refusals | 3/3 | 3/3 |

No measured improvement on these fixtures. The judge and generator use the same model. The evaluation covers local retrieval and generation, excluding the hosted providers and the extractive comparison path. A separate two-file test distinguished 24 and 18 days, verified both source IDs, and rejected foreign files. A small Docker test of 16 authenticated reads with concurrency four measured median 88 ms and p95 105 ms in the final combined run. Neither measurement establishes an SLA.

Before real client onboarding, test independent cloud quality, verified email delivery, hosted recovery and incident alerts. Complete a privacy review and a security assessment including parser resource limits and prompt injection. This candidate is intended for controlled demonstrations.


## Operational handoff

Run `node frontend/tests/intelligence.mjs` against a disposable workspace on port 10000 to test browser OCR, highlighted PDF citations, themes, retention and account isolation. The explicit `--hosted` option uses synthetic data and consumes real demo quotas. Local mode also tests a second owner. The new [local report](../rag-service/eval/results/intelligence.json) reproduced the metrics above. It predates the hosted parser upgrade and covers factual Q&A, not OCR, translations or summaries.

The deployed and registry Python images use `runtime.txt`. The local evaluation Compose build uses legacy `requirements.txt` for RAGAS compatibility. Keep it isolated with trusted fixtures only. Scheduled GitHub checks cover daily service readiness and weekly package audits. Inspect failed Actions runs and configure notifications in GitHub. No incident destination or automatic post-promotion rollback is configured. For the current pilot the previous release is v1.0.0-rc.2 at 1f95f48. For an older rollback to 63036de, leave the additive V10 column in place on rollback. The older 63036de app will only enforce the old seven-day cleanup policy, so preserve shortened deadlines operationally.

For an approved backup destination only, use pg_dump matching the database version, age, a restricted libpq service entry and provider CA. Provide PGSERVICE, AGE_RECIPIENT and BACKUP_DIR to `infra/backup.sh` on a trusted backup host. Keep the decryption identity separate. Use a private scheduler only after verifying a restore with age decryption piped into pg_restore --exit-on-error --single-transaction on an empty isolated pgvector database. Verify expiring files, account access and citations. Set a deletion policy for archives. No hosted data is backed up automatically by this repository.

## Pilot release checks

- Start from **Documents**. Search by filename, then use **Chat →** on a ready file to open a new chat with that file selected. Check **View usage** for remaining shared request counts. Provider quotas can be lower. Requests in flight can also change these figures.
- Cloud indexing sends up to six passages from the same upload at once. Responses must contain one finite, nonzero vector per passage. Batching reduces HTTP calls without reducing billable input size. Keep provider billing disabled. Local Ollama continues to use one prompt per call.
- Email remains optional. Use server secrets only. A configured HTTPS sender takes priority. Do not publish keys or codes. Before activation, test the verified sender in isolation with an approved inbox, expiration, replay, throttling, reset and old session invalidation. Unverified accounts need a previously enrolled key for recovery. Disable the keys again if delivery fails.
- The operator dashboard is opt-in. Verify the administrator identity before assigning WORKSPACE_ADMIN_ID. To exercise it safely, run `bash infra/test-workspace-restart.sh --restore`. Only the synthetic user receives the role in that disposable database.
- Run `bash infra/test-encrypted-recovery.sh` to test the archive script with a throwaway key, database and vector. The monthly recovery workflow repeats this drill using synthetic data. It never accesses Neon. It does not provide hosted backups.
- Check `/release.txt` against the expected Git SHA, then verify the readiness and hosted demo workflows. Scheduled checks run daily and after successful image publication. A mismatch fails the workflow. Review the deployment status before any manual rollback. For the previous release, check the Render commit directly because that version does not expose the revision endpoint.
- For a fresh disposable stack, run `node frontend/tests/release.mjs`. The read test issues 128 requests at concurrency eight on loopback. Keep stress tests off the shared deployment. Hosted testing is restricted to disposable samples within application quotas.

### Public preview
Publish only the static files from the repository root with `git subtree push --prefix preview origin gh-pages`. Pages serves the branch root. Run `cd frontend && node tests/preview.mjs` to simulate a gateway failure. Use `node tests/preview.mjs --hosted` after at least 16 minutes without Render requests to exercise the initial page, example citations, anonymous readiness and live handoff. An external visit can interrupt idle time. Check the release and logs before diagnosing a slow startup. The preview sends no cookies, uploads or AI queries. It stops retrying after 150 seconds.
