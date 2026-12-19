# Enterprise Knowledge Assistant

[![CI](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/workflows/ci.yml)
[![Build & Push Images](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/workflows/build-and-push.yml/badge.svg)](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/workflows/build-and-push.yml)

Run the full document assistant locally with Ollama or try a hosted example using a fictional employee handbook.

[Account recovery, privacy and pilot operations](docs/PILOT.md)

## [Open the interactive preview](https://yagvallkyamishra-31.github.io/Enterprise-Knowledge-Assistant/)

Type a question about the fictional handbook or choose an example. Both share three questions per session. Typed questions require consent to cloud processing. Never enter private information. Try the paid leave question to check the citation, then ask about France to see how the assistant handles a missing fact. The preview works independently while the free instance starts. Select Open live demo when ready.

The demo uses Render, Neon, Groq and Cloudflare Workers AI. The open handbook uses fictional documents. The [open beta workspace](https://enterprise-knowledge-assistant-ylhe.onrender.com/workspace/register) supports small synthetic uploads and cited answers. Use sample data only. See [setup and retention](docs/CLOUD_SETUP.md#open-beta-workspace). The full application keeps uploads and unrestricted chat local by default.

See the [hosted browser tests](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/workflows/hosted-demo.yml), [delivery plan](docs/DELIVERY.md) and [setup guide](docs/CLOUD_SETUP.md).

## 1.0 release candidate

[Walkthrough, API and operating guide](docs/RELEASE.md) · [Local benchmark](rag-service/eval/results/candidate.json) · [Recovery drill](docs/RELEASE_CHECKS.md)

In Documents, choose **Upload sample policy**, then **Ask a question** and **New conversation**. Try “How many days of paid leave do employees receive each year?” Use **Chat options** to narrow the search, compare two ready documents, rename a conversation or export it with citations. Use fictional samples only.

## Architecture

The system follows a polyglot microservice architecture designed for isolation and scalability:
- **Backend (Java/Spring Boot)**: Handles authentication (JWT), user session management, and orchestrates the database interactions.
- **RAG Service (Python/FastAPI)**: Manages document chunking, embeddings, and context retrieval via pgvector. Streams the final augmented prompt to the local LLM.
- **LLM Runtime (Ollama)**: Runs locally on the host, performing generation based on the grounded context.
- **Reverse Proxy (Caddy)**: Routes frontend and API traffic seamlessly, providing HTTPS termination.

## Tech Stack

| Layer          | Technology                          |
|----------------|-------------------------------------|
| Backend        | Java 21, Spring Boot 3.3, Maven     |
| AI Service     | Python 3.11, FastAPI, Uvicorn       |
| Database       | PostgreSQL 16 + pgvector            |
| LLM Runtime    | Ollama (self-hosted)                |
| Reverse Proxy  | Caddy                               |
| Containers     | Docker, Docker Compose              |

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) ≥ 24.0
- [Docker Compose](https://docs.docker.com/compose/install/) ≥ 2.20
- ~8 GB RAM available for Ollama model inference

## Local development

From the repository root, install Node 22, start Docker and Ollama, then run the following commands. Before starting Compose, set unique values for DB_PASSWORD, JWT_SECRET (base64-encoded, at least 32 random bytes) and INTERNAL_API_KEY in the local .env file. Keep it out of Git.

```bash
cp -n .env.example .env
ollama pull phi3:mini
ollama pull nomic-embed-text
docker compose up -d --build
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000. For a self-hosted stack using published images, review the configuration in [docker-compose.prod.yml](docker-compose.prod.yml) before running `docker compose -f docker-compose.prod.yml up -d`. Keep the private stack off the public internet.

## Verification

- Run `bash infra/test-private.sh` with the local models above. This creates a separate Compose project without published ports, checks authentication, document processing, cross-account isolation and chat history, then removes its temporary containers and volumes.
- Run `node --test frontend/tests/*.test.mjs` to check stream parsing and citation assertions offline.
- Follow the [demo test guide](docs/CLOUD_SETUP.md) for local and hosted browser checks.

## Retrieval Quality

The [local RAGAS benchmark](rag-service/eval/README.md) uses 12 factual questions and three separate abstention tests over two sample documents. The [run report](rag-service/eval/results/latest_run.json) includes individual answers, retrieved passages, metric coverage, model digests and timing.

Phi-3 Mini answers and judges the questions. This small self-evaluation is useful for finding regressions. Score changes can reflect generation variability, and a high score does not guarantee factual accuracy.
