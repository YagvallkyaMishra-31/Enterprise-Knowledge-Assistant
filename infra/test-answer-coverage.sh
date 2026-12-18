#!/usr/bin/env bash
# Disposable Ollama and pgvector smoke benchmark. Review answers against the
# reference file separately. Coverage cannot establish semantic correctness.
cd "$(dirname "$0")/.." || exit 1
docker build -q -f infra/demo/Dockerfile -t eka-demo:local . || exit 1
set -eu
export DEMO_DB_PASSWORD="$(openssl rand -hex 24)" WORKSPACE_ENABLED=true
project="eka-probes-$(openssl rand -hex 5)"
compose() { docker compose --env-file /dev/null -p "$project" -f infra/demo/compose.yml "$@"; }
trap 'compose down --volumes >/dev/null 2>&1' EXIT
compose up -d >/dev/null 2>&1
for i in {1..60}; do if curl -sf http://localhost:10000/api/health|grep -q UP;then break;fi;sleep 2;done
compose cp rag-service/eval/test_questions.json demo:/tmp/questions.json
compose cp eval_docs/apollo11.txt demo:/tmp/apollo11.txt
compose cp eval_docs/photosynthesis.txt demo:/tmp/photosynthesis.txt
compose exec -T demo python -u - <<'PY'
import httpx,secrets,json,time
from pathlib import Path
from app.core.db import get_db_connection
from app.services.rag_query_service import execute_rag_query
from app.core.generation import FALLBACK
client=httpx.Client(base_url='http://localhost:10000/workspace/api/',timeout=60)
user=dict(email=secrets.token_hex(12)+'@example.invalid',password=secrets.token_hex(16),fullName='Bench',consent=True)
client.headers['Authorization']='Bearer '+client.post('auth/register',json=user).raise_for_status().json()['accessToken']
for file in ['apollo11.txt','photosynthesis.txt']:
    client.post('documents',files={'file':(file,Path('/tmp',file).read_bytes(),'text/plain')}).raise_for_status()
for i in range(60):
    if [x['uploadStatus'] for x in client.get('documents').json()]==['READY','READY']:break
    time.sleep(1)
else:raise RuntimeError('Index failed')
with get_db_connection() as db,db.cursor() as cur:
    cur.execute('select id from users where email=%s',(user['email'],))
    owner=str(cur.fetchone()[0])
for i,row in enumerate(json.load(open('/tmp/questions.json'))):
    result=execute_rag_query(owner,row['question'])
    if i < 12:
        expected = 'apollo11.txt' if i < 6 else 'photosynthesis.txt'
        assert any(x['filename'] == expected for x in result['sources']), i+1
        assert result['answer'] and result['answer'] != FALLBACK, i+1
    else:
        assert result['answer'] == FALLBACK and not result['sources'], i+1
    print(i+1, [x['filename'] for x in result['sources']],result['answer'])
PY
