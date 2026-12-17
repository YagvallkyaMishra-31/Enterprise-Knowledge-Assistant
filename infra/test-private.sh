#!/usr/bin/env bash
# Disposable local integration test. Requires Docker Compose and native Ollama.
set -euo pipefail
cd "$(dirname "$0")/.."
project="eka-test-$(openssl rand -hex 8)"
export DB_PASSWORD="$(openssl rand -hex 24)"
export JWT_SECRET="$(openssl rand -base64 48)"
export INTERNAL_API_KEY="$(openssl rand -hex 24)"
export OLLAMA_BASE_URL=http://host.docker.internal:11434
export DB_NAME=sample DB_PORT=5432 DB_USERNAME=postgres
overlay=$(mktemp)
cat > "$overlay" <<'YAML'
services:
  backend:
    environment:
      APP_UPLOAD_SWEEP_MS: "1500"
      APP_UPLOAD_DATABASE: "${APP_UPLOAD_DATABASE:-false}"
    ports: !reset []
  rag-service:
    environment:
      EXPECT_DATABASE_UPLOAD: "${APP_UPLOAD_DATABASE:-false}"
    ports: !reset []
  postgres:
    ports: !reset []
YAML
stack() {
  docker compose --env-file /dev/null -p "$project" -f docker-compose.yml -f "$overlay" "$@"
}
cleanup() {
  if [[ $? -ne 0 ]]; then
    stack logs --no-log-prefix backend | grep -E "Exception|Answer stream failed" | cut -c 1-180 | tail -8 || true
  fi
  stack down --volumes
  rm -f "$overlay"
}
trap cleanup EXIT
stack up -d --build
stack exec -T rag-service python - <<'PY'
import httpx
import time
for _ in range(90):
    try:
        if all(httpx.get(url, timeout=2).status_code == 200 for url in
               ["http://backend:8080/api/health", "http://localhost:8000/health"]):
            break
    except httpx.HTTPError:
        pass
    time.sleep(1)
else:
    raise SystemExit("Private stack failed to become healthy")
PY
stack exec -T rag-service python -u - < rag-service/tests/ingestion_e2e.py
