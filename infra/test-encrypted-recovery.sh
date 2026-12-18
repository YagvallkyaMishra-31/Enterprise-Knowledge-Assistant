#!/usr/bin/env bash
# No hosted credentials, volumes, or external ports. The age key dies with the test DB.
set -euo pipefail
cd "$(dirname "$0")/.."
db="eka-restore-$(openssl rand -hex 8)"
docker run -d --name "$db" -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" pgvector/pgvector:pg16 >/dev/null
trap 'docker rm -fv "$db" >/dev/null' EXIT
docker exec "$db" bash -ec 'apt-get update -qq && apt-get install -y -qq --no-install-recommends age >/dev/null'
docker exec "$db" mkdir -p /test/infra /archives
docker cp infra/backup.sh "$db:/test/infra/backup.sh"
docker exec -i "$db" bash -se <<'CHECK'
set -euo pipefail
umask 077
export PGUSER=postgres
createdb fixture
psql -d fixture -v ON_ERROR_STOP=1 <<'SQL'
CREATE EXTENSION vector;
CREATE TABLE sample(id int PRIMARY KEY, note text, embedding vector(3));
INSERT INTO sample VALUES(1,'synthetic citation','[1,2,3]');
SQL
printf '[fixture]\nhost=/var/run/postgresql\nuser=postgres\ndbname=fixture\n' > /tmp/services
age-keygen -o /tmp/identity 2>/dev/null
export AGE_RECIPIENT="$(age-keygen -y /tmp/identity)"
export PGSERVICEFILE=/tmp/services PGSERVICE=fixture BACKUP_DIR=/archives
bash /test/infra/backup.sh
unset PGSERVICE
createdb recovered
age -d -i /tmp/identity /archives/*.age | pg_restore --exit-on-error --single-transaction -d recovered
psql -d recovered -Atc 'SELECT note, embedding::text FROM sample' | grep -Fx 'synthetic citation|[1,2,3]'
echo 'PASS encrypted backup and isolated pgvector restore'
CHECK
