#!/usr/bin/env bash
# Opt-in only. Use libpq service configuration and a protected password file.
set -euo pipefail
umask 077
: "${PGSERVICE:?Set the name of an authorized PostgreSQL service}"
: "${AGE_RECIPIENT:?Set a public age recipient}"
: "${BACKUP_DIR:?Set a private destination outside this repository}"
[[ "$AGE_RECIPIENT" == age1* && -d "$BACKUP_DIR" ]] || exit 2
repo=$(cd "$(dirname "$0")/.." && pwd -P)
dest=$(cd "$BACKUP_DIR" && pwd -P)
case "$dest/" in "$repo/"*) echo "Use a directory outside the checkout" >&2; exit 2;; esac
export PGSSLMODE=verify-full PGCONNECT_TIMEOUT=12
tmp=$(mktemp "$dest/.eka.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
pg_dump --no-password --format=custom --no-owner --no-acl | age -r "$AGE_RECIPIENT" > "$tmp"
test -s "$tmp"
ln "$tmp" "$dest/knowledge-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
echo 'Encrypted archive written. Verify a restore in an isolated database.'
