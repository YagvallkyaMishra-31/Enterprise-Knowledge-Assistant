#!/usr/bin/env bash
# Disposable local deployment. Requires Docker, Node, frontend dependencies and local Ollama.
set -euo pipefail
cd "$(dirname "$0")/.."
export DEMO_DB_PASSWORD="$(openssl rand -hex 24)"
export WORKSPACE_ENABLED=true
project="eka-restart-$(openssl rand -hex 8)"
compose() { docker compose -p "$project" -f infra/demo/compose.yml "$@"; }
wait_ready() {
  for attempt in {1..60}; do
    if curl -fs --max-time 3 http://localhost:10000/api/demo | grep -q '"ready":true'; then return; fi
    sleep 2
  done
  echo 'Workspace did not become ready' >&2
  return 1
}
docker build -q -t eka-demo:local -f infra/demo/Dockerfile .
work=$(mktemp -d)
cleanup() {
  if [[ -n "${runner:-}" ]]; then kill "$runner" 2>/dev/null || true; fi
  compose down --volumes
  rm -f "$work/resume" "$work/result" "$work/restore.yml"
  rmdir "$work"
}
trap cleanup EXIT
compose up -d
wait_ready
mkfifo "$work/resume"
exec 3<>"$work/resume"
EKA_RESTORE_TEST="${1:-}" node frontend/tests/workspace.mjs --pause-for-restart <&3 >"$work/result" 2>&1 &
runner=$!
for attempt in {1..180}; do
  if grep -q '^REPLACE TEST CONTAINER' "$work/result"; then break; fi
  if ! kill -0 "$runner" 2>/dev/null; then cat "$work/result"; exit 1; fi
  sleep 1
done
grep -q '^REPLACE TEST CONTAINER' "$work/result"
if [[ "${1:-}" == "--restore" ]]; then
  # Keep all data inside the disposable stack. Never connect to the hosted database.
  compose stop demo
  compose exec -T db createdb -U postgres restored
  compose exec -T db pg_dump -U postgres -Fc sample |
    compose exec -T db pg_restore -U postgres --exit-on-error --single-transaction -d restored
  # Assign only the disposable synthetic owner in this isolated restore.
  export TEST_OPERATOR_ID
  TEST_OPERATOR_ID=$(compose exec -T db psql -U postgres -d restored -Atc "SELECT user_id FROM documents JOIN document_originals ON documents.id=document_originals.document_id")
  [[ "$TEST_OPERATOR_ID" =~ ^[0-9a-f-]{36}$ ]]
  cat > "$work/restore.yml" <<'YAML'
services:
  demo:
    environment:
      DB_NAME: restored
      WORKSPACE_ADMIN_ID: ${TEST_OPERATOR_ID}
YAML
  docker compose -p "$project" -f infra/demo/compose.yml -f "$work/restore.yml" up -d --no-deps --force-recreate demo
  compose exec -T demo printenv DB_NAME | grep -qx restored
  echo 'PASS restored local PostgreSQL snapshot into a separate database'
else
  compose up -d --no-deps --force-recreate demo
fi
wait_ready
echo resume >&3
status=0
wait "$runner" || status=$?
runner=''
cat "$work/result"
exit "$status"
