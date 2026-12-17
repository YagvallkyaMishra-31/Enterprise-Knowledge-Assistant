# 📊 Enterprise Knowledge Assistant — Complete Project Status Report
**Generated:** 13 November 2026 · **Last Updated:** 13 November 2026, 7:49 PM IST

---

## 🎯 What This Project Is

A **production-grade RAG (Retrieval-Augmented Generation) platform** where users upload documents (PDF, TXT, MD) and get answers that are **always grounded in and cited from their own content** — fully self-hosted, zero vendor lock-in, with measurable retrieval quality.

---

## ✅ What Is DONE (Phase-by-Phase Breakdown)

Your project was built across **10 phases**, all of which have been **completed and merged to `main`**:

### Phase 1 — Scaffolding ✅
- Project structure created: `backend/`, `rag-service/`, `frontend/`
- Docker Compose dev environment with PostgreSQL 16 + pgvector

### Phase 2 — Authentication (USP #5: Secure Multi-User) ✅
- JWT-based auth with access + refresh tokens
- Spring Boot `SecurityConfig`, `JwtService`, `JwtAuthenticationFilter`
- `users` table with hashed passwords
- Flyway migrations: [V1__init_schema.sql](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/backend/src/main/resources/db/migration/V1__init_schema.sql), [V2__add_refresh_tokens.sql](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/backend/src/main/resources/db/migration/V2__add_refresh_tokens.sql)

### Phase 3 — Document Upload & Management ✅
- File upload (PDF/TXT/MD, up to 50 MB)
- `DocumentController`, `DocumentService`, `FileStorageService`
- `documents` table with status tracking (`PENDING → PROCESSING → READY / FAILED`)

### Phase 4 — Document Processing Pipeline (USP #1: Polyglot Architecture) ✅
- **Python FastAPI RAG service** handles extraction → chunking → embedding
- [extraction.py](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/core/extraction.py): Text extraction from PDF/TXT/MD
- [chunking.py](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/core/chunking.py): Text splitting into indexable chunks
- [embeddings.py](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/core/embeddings.py): 768-dim vector embeddings via `nomic-embed-text`
- [document_processor.py](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/services/document_processor.py): Full pipeline orchestration
- `document_chunks` table with `vector(768)` column + pgvector indexes

### Phase 5 — RAG Retrieval & Grounded Generation (USP #2: Cited Answers) ✅
- [retrieval.py](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/core/retrieval.py): Cosine-distance vector search with `<=>` operator, filtered by `user_id` + `READY` status
- Threshold-gated: chunks beyond `RAG_MAX_DISTANCE=0.6` are excluded
- **Honest fallback**: if no chunks match, system says "I don't have enough information" instead of hallucinating
- [generation.py](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/core/generation.py): Ollama LLM integration with strict system prompt

### Phase 6 — Chat Endpoints & Streaming (USP #7: Streaming Responses) ✅
- Chat sessions (`chat_sessions` table) + Q&A pairs (`qa_pairs` table with `context_chunks` JSONB)
- **SSE streaming** from Python → Java → Frontend (token-by-token)
- `ChatController`, `ChatSessionController` in Spring Boot
- `RagIntegrationService` orchestrates Java ↔ Python communication

### Phase 7 — RAGAS Evaluation Harness (USP #4: Measurable Quality) ✅
- Full [RAGAS evaluation suite](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/eval/README.md) with local LLM-as-judge
- See the [Phase 12 run report](../rag-service/eval/results/latest_run.json) for measured scores and coverage.
- Test docs in [eval_docs/](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/eval_docs) (`apollo11.txt`, `photosynthesis.txt`)
- Lightweight eval script for quick sanity checks
- See [local evaluation instructions](../rag-service/eval/README.md) for the current judge configuration.

### Phase 8 — Frontend (React + Vite + Tailwind) ✅
- [LoginPage](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/frontend/src/pages/LoginPage.jsx) — split-screen with brand panel
- [RegisterPage](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/frontend/src/pages/RegisterPage.jsx)
- [DocumentsPage](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/frontend/src/pages/DocumentsPage.jsx) — upload, status tracking with polling, delete
- [ChatPage](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/frontend/src/pages/ChatPage.jsx) — sidebar with sessions, SSE streaming, citation blocks, fallback indicator
- Auth context with JWT token management
- Protected & guest routes

### Phase 9 — CI/CD (USP #6: Production Deployment) ✅
- [ci.yml](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/.github/workflows/ci.yml): Backend compile+test (Maven), RAG service syntax check, Frontend build
- [build-and-push.yml](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/.github/workflows/build-and-push.yml): Multi-arch (amd64+arm64) Docker images → GHCR, triggered after CI passes
- 1 unit test: [JwtServiceTest.java](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/backend/src/test/java/com/knowledgeassistant/backend/config/JwtServiceTest.java)

### Phase 10 — Production Deployment ✅
- [docker-compose.prod.yml](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/docker-compose.prod.yml): Pre-built GHCR images, Caddy reverse proxy, healthchecks
- [Caddyfile](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/Caddyfile): Routes `/api/*` → backend, everything else → frontend
- Cloudflare Tunnel for ephemeral public access
- [bootstrap.sh](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/infra/bootstrap.sh) for VPS setup

---

## 🔧 Mac M5 Migration — Bugs Found & Fixed (13 Nov 2026 Session)

After cloning the project onto a fresh Mac M5 (Apple Silicon, macOS 26.6), the following **5 critical bugs** were discovered and fixed. The project would not function at all without these fixes.

---

### Bug #1: Hardcoded Windows Path in Dev Docker Compose ✅ FIXED

> **File:** [docker-compose.yml L62](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/docker-compose.yml#L62)

**What was wrong:**
The `rag-service` volume mount had an absolute Windows path hardcoded from when the project was developed on Windows:
```yaml
# BEFORE (broken on Mac/Linux):
volumes:
  - C:/tmp/knowledge-assistant-uploads:/app/uploads:ro
```
This would cause `docker compose up` to immediately fail on any non-Windows machine with a "no such directory" error.

**How it was fixed:**
Replaced with a named Docker volume that works on all operating systems:
```yaml
# AFTER (works everywhere):
volumes:
  - document-uploads:/app/uploads:ro
```
The `document-uploads` named volume is already defined at the bottom of the compose file and is shared with the backend service, so this is both correct and consistent.

---

### Bug #2: INTERNAL_API_KEY Mismatch Between Backend & RAG Service ✅ FIXED

> **File:** [docker-compose.yml](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/docker-compose.yml) (backend section)

**What was wrong:**
When you uploaded a document or asked a question, the backend (Spring Boot) calls the RAG service's internal API endpoints (`/internal/process-document`, `/internal/query-stream`). These endpoints require a shared API key in the `X-Internal-API-Key` header.

The problem was a **key mismatch**:
- The `.env` file had: `INTERNAL_API_KEY=this-is-a-super-secret-key-for-internal-api`
- The RAG service container received this key correctly via the compose environment
- But the **backend container never received `INTERNAL_API_KEY`** — it wasn't listed in its environment block at all
- So the backend used its hardcoded default from `application.yml`: `default-dev-key`
- The RAG service saw `default-dev-key` but expected `this-is-a-super-secret-key-for-internal-api` → **HTTP 401 Unauthorized on every internal call**

**Symptoms in the UI:**
- Documents uploaded but stayed stuck at `PENDING` forever (processing never triggered)
- Chat showed: *"RAG service returned HTTP 401"* and *"No matching documents found"*

**How it was fixed:**
Added `INTERNAL_API_KEY` to the backend's environment section in docker-compose.yml:
```yaml
backend:
  environment:
    # ... existing vars ...
    INTERNAL_API_KEY: ${INTERNAL_API_KEY:-default-dev-key}   # ← ADDED
```
Now both services read the same key from `.env`.

---

### Bug #3: DB_HOST Leak — RAG Service Couldn't Connect to PostgreSQL ✅ FIXED

> **File:** [docker-compose.yml](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/docker-compose.yml) (rag-service section)

**What was wrong:**
The RAG service's `DB_HOST` was set using a variable substitution: `DB_HOST: ${DB_HOST:-postgres}`. The intention was to default to `postgres` (the Docker service name) if `DB_HOST` wasn't set. But `.env.example` (and therefore `.env`) contained:
```
DB_HOST=localhost
```
So the substitution resolved to `localhost` instead of `postgres`. Inside the Docker container, `localhost` points to the container itself, **not the Postgres container** → connection refused on every database operation.

**Symptoms in the RAG logs:**
```
Failed to process document: connection to server at "localhost" (127.0.0.1), 
port 5432 failed: Connection refused
```

**How it was fixed:**
Hardcoded the Docker service hostname directly instead of using variable substitution:
```yaml
# BEFORE:
DB_HOST: ${DB_HOST:-postgres}
POSTGRES_HOST: ${DB_HOST:-postgres}

# AFTER:
DB_HOST: postgres
POSTGRES_HOST: postgres
```
This ensures the RAG service always connects to the Postgres container via the Docker network, regardless of what `.env` says for `DB_HOST`.

---

### Bug #4: Missing Embedding Model (`nomic-embed-text`) ✅ FIXED

**What was wrong:**
The RAG service uses the `nomic-embed-text` model running on Ollama to create vector embeddings for document chunks. On the old Windows machine, this model was already pulled. On the fresh Mac, **only `phi3:mini` (the chat model) was pulled** — the embedding model was never installed.

When the RAG service tried to embed document chunks, Ollama returned:
```
HTTP 404: {"error":"model \"nomic-embed-text\" not found, try pulling it first"}
```

**How it was fixed:**
```bash
ollama pull nomic-embed-text    # Downloaded 274 MB
```
After pulling, document processing was manually re-triggered for the already-uploaded CV, which then succeeded:
- Document status changed from `PENDING` → `READY`
- 5 chunks were created and embedded in pgvector

---

### Bug #5: Docker Credential Helper Not in PATH ✅ FIXED

**What was wrong:**
On first `docker compose up --build`, the build stage failed when pulling base images:
```
ERROR: exec: "docker-credential-desktop": executable file not found in $PATH
```
Docker Desktop on macOS installs its binaries to `~/.docker/bin/` instead of `/usr/local/bin/`. The Docker config (`~/.docker/config.json`) had `"credsStore": "desktop"` which requires `docker-credential-desktop` to be findable in PATH.

**How it was fixed:**
Removed the `credsStore` key from `~/.docker/config.json`:
```json
// BEFORE:
{ "credsStore": "desktop", ... }

// AFTER:
{ ... }  // credsStore removed
```
Since no private registries are needed (all base images are public Docker Hub images), the credential store is unnecessary. The Docker CLI then falls back to anonymous pulls, which work fine.

---

## 🛠 Full History of Steps Taken to Fix Issues

### Pre-Migration Fixes (Windows era)

| Problem | What Was Done |
|---------|---------------|
| WSL2/Docker crashes (Ollama OOM) | Moved Ollama to native Windows host; fixed DNS cache issue ([commit 9e7e7d0](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant)) |
| SSL/proxy issues behind Sophos | Added [sophos_ca.crt](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/sophos_ca.crt), [check-cert.ps1](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/check-cert.ps1), backend has [proxy-ca.pem](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/backend/certs/proxy-ca.pem) |
| RAGAS evaluation too slow | Implemented `keep_alive=5m`, `num_predict=200` for judge calls; added lightweight eval script |
| RAGAS used fake keyword-overlap scores | Fixed to use real LLM-judge metrics ([commit 20511e7](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant)) |
| Schema mismatch on Phase 6 | Fixed in [commit a195ce6](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant) |

### Mac M5 Migration Fixes (13 Nov 2026)

| Problem | Error Seen | Root Cause | Fix |
|---------|-----------|------------|-----|
| Windows path in compose | Docker error: directory not found | `C:/tmp/...` hardcoded | Replaced with `document-uploads` named volume |
| HTTP 401 on all internal API calls | UI: "RAG service returned HTTP 401" | Backend missing `INTERNAL_API_KEY` env var | Added `INTERNAL_API_KEY` to backend in docker-compose.yml |
| RAG can't reach Postgres | `Connection refused` on `localhost:5432` | `.env` `DB_HOST=localhost` leaked into container | Hardcoded `DB_HOST: postgres` for rag-service |
| Embedding fails with 404 | `model "nomic-embed-text" not found` | Model never pulled on new machine | Ran `ollama pull nomic-embed-text` |
| Docker build fails | `docker-credential-desktop not in PATH` | macOS Docker installs to `~/.docker/bin` | Removed `credsStore` from Docker config |
| CV stuck at PENDING | Document never processed | Caused by bugs #2, #3, #4 above | Manually re-triggered processing after fixes |

### Mac M5 Environment Setup (13 Nov 2026)

| Tool | Version | How Installed |
|------|---------|---------------|
| Homebrew | Latest | Installer script + PATH added to `~/.zprofile` |
| Docker Desktop | 4.99.0 | `brew install --cask docker` |
| Ollama | 0.40.16 | `brew install ollama` (includes Apple MLX acceleration) |
| phi3:mini | 2.2 GB | `ollama pull phi3:mini` |
| nomic-embed-text | 274 MB | `ollama pull nomic-embed-text` |
| Node.js | 22.23.5 | `brew install node@22` + PATH added |
| `.env` file | — | Copied from `.env.example` |

---

## 📊 Updated Overall Completion Summary

```
┌──────────────────────────────────┬────────────┬──────────────────────────────┐
│ Component                        │ Status     │ Completeness                 │
├──────────────────────────────────┼────────────┼──────────────────────────────┤
│ Backend (Spring Boot)            │ ✅ Done    │ ~90% (needs more tests)      │
│ RAG Service (FastAPI)            │ ✅ Done    │ ~90% (chunkText citation bug)│
│ Frontend (React)                 │ ✅ Done    │ ~85% (no tests, no 404)      │
│ Database Schema                  │ ✅ Done    │ ~95%                         │
│ Auth (JWT)                       │ ✅ Done    │ ~95%                         │
│ Document Processing Pipeline     │ ✅ Done    │ ~95%                         │
│ RAG Retrieval + Generation       │ ✅ Done    │ ~90%                         │
│ SSE Streaming                    │ ✅ Done    │ ~90%                         │
│ RAGAS Evaluation                 │ See Phase 12 run report                     │
│ CI/CD                            │ ✅ Done    │ ~75% (minimal tests)         │
│ Production Deployment            │ ✅ Done    │ ~80% (ephemeral tunnel)      │
│ Dev Environment (docker-compose) │ ✅ Fixed   │ ~95% (was broken, now works) │ ← IMPROVED
│ Mac M5 Setup                     │ ✅ Done    │ 100% (all tools installed)   │ ← NEW
│ Documentation & Presentation     │ ⚠️ Partial │ ~50% (no screenshots/video)  │
│ Testing                          │ ❌ Weak    │ ~15% (1 unit test total)     │
├──────────────────────────────────┼────────────┼──────────────────────────────┤
│ OVERALL                          │            │ ~83%                         │ ← UP from ~80%
└──────────────────────────────────┴────────────┴──────────────────────────────┘
```

---

## 🟢 Current Live Status (Right Now)

All services are running on `localhost`:

| Service | Status | URL / Port |
|---------|--------|------------|
| Frontend (Vite dev server) | 🟢 Running | [http://localhost:3000](http://localhost:3000) |
| Backend (Spring Boot) | 🟢 Running | [http://localhost:8080](http://localhost:8080) — `/api/health` → `{"status":"UP"}` |
| RAG Service (FastAPI) | 🟢 Running | [http://localhost:8000](http://localhost:8000) — `/health` → `{"status":"ok"}` |
| PostgreSQL + pgvector | 🟢 Healthy | `localhost:5432` |
| Ollama (phi3:mini + nomic-embed-text) | 🟢 Running | `localhost:11434` (native Apple Silicon, MLX accelerated) |

**Uploaded Document:** `Yagvallkya_CV_Cognizant.pdf` → Status: **READY** (5 chunks embedded)

---

## ⚠️ Remaining Gaps Still To Address

### 🔴 Critical for Presentation

| # | Problem | Status |
|---|---------|--------|
| 1 | **No screenshots exist** | ❌ Still missing — README references broken placeholder links |
| 2 | ~~Hardcoded Windows path in dev compose~~ | ~~✅ FIXED~~ |
| 3 | **Only 1 unit test** | ❌ Still only `JwtServiceTest.java` |
| 4 | **Ephemeral demo URL** | ❌ Cloudflare Tunnel URL is temporary |

### 🟡 Presentation Gaps

| # | Gap | Status |
|---|-----|--------|
| 5 | **No architecture diagram** | ❌ Still missing |
| 6 | **No API documentation** | ❌ No Swagger/OpenAPI |
| 7 | **No demo video** | ❌ Still missing |
| 8 | **RAGAS evidence** | [Run report](../rag-service/eval/results/latest_run.json) |

### 🟠 Technical Debt

| # | Debt | Status |
|---|------|--------|
| 9 | **`chunkText` missing from citation sources** | ❌ Frontend shows doc name but no text excerpt |
| 10 | **No HTTPS in dev** | ❌ Caddy only on `:80` |
| 11 | **No rate limiting** | ❌ |
| 12 | **No pagination** | ❌ |
| 13 | **No error boundary / 404 page** | ❌ |

---

## 🚀 Recommended Next Steps (Priority Order)

> [!IMPORTANT]
> To get from **83% → presentation-ready (~95%)**:

1. **📸 Take screenshots** — Login, Documents (with READY status), Chat with citations, Fallback state → save to `docs/screenshots/`
2. **🏗 Add architecture diagram** — Mermaid diagram in README showing: User → Caddy → Frontend / Backend → RAG Service → Ollama + pgvector
3. **🐛 Fix `chunkText` in citations** — Add `"chunkText": c["chunkText"]` to [rag_query_service.py L48](file:///Users/yagvallkyamishra/Documents/MyData/Enterprise%20Knowledge%20Assistant/rag-service/app/services/rag_query_service.py#L48) so the frontend can display source text
4. Re-run the [local benchmark](../rag-service/eval/README.md) when retrieval or model settings change.
5. **🧪 Add 3-5 more tests** — Auth flow, document upload, RAG query
6. **🎬 Record a 2-3 min demo video** — Full flow from login → upload → chat with citations
