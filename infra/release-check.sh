#!/usr/bin/env bash
# One disposable acceptance run. Requires the local Ollama models and port 10000.
set -euo pipefail
cd "$(dirname "$0")/.."
project="eka-accept-$(openssl rand -hex 8)"
export DEMO_DB_PASSWORD="$(openssl rand -hex 24)"
export WORKSPACE_ENABLED=true
compose() { docker compose --env-file /dev/null -p "$project" -f infra/demo/compose.yml "$@"; }
docker build -q -f infra/demo/Dockerfile -t eka-demo:local .
trap 'compose down --volumes' EXIT
compose up -d
for attempt in {1..70}; do
  if curl -fs --max-time 3 http://localhost:10000/api/health | grep -q '"UP"'; then break; fi
  sleep 2
done
curl -fsS --max-time 5 http://localhost:10000/api/health | grep -q '"UP"'
node frontend/tests/recovery.mjs
node frontend/tests/release.mjs
node frontend/tests/demo.mjs
# The two-account test consumes the four shared questions in a UTC minute.
sleep $((61 - 10#$(date -u +%S)))
node frontend/tests/workspace.mjs --sample
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' "$(compose ps -q demo)"
