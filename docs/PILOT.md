# Hosted pilot operations

Use fictional or non-sensitive files. Do not promise uptime or use the pilot as the only copy of a file. Clients must review the processor list, retention, acceptable use and incident contact before real data is accepted.

## Account safety

Open Account security after signing in. Confirm the address and create a single-use recovery key with the current password. Store it privately. Replacement, revocation or a password reset invalidates it. Sign out everywhere invalidates the account's sessions. Recheck recovery settings after a password change. A recovery key does not verify an email.

An unverified account without a password, valid session or previously enrolled key cannot be securely recovered from mailbox access alone. Do not change verification flags or hand documents to claimants. If independently established ownership is unavailable, offer a separate account with a different address. Do not accept screenshots, filenames or personal facts as sufficient proof.

## Data lifecycle

The browser sends account and file requests to Render. Neon stores account data, document originals, vectors and chat history. Cloudflare receives text for embeddings. Groq can receive questions, context and passages. Brevo receives addresses and transactional messages. Provider retention may differ. The signed-in JSON export contains profile information, file metadata, conversations and citations. It excludes credentials, embeddings and original files. Protect exported copies separately.

Files expire through a periodic job while the app is awake. The normal deadline is seven days, with optional shorter retention. Bookmarks do not extend retention. Delete files and check that dependent answers disappear. Delete the beta account from Documents to remove live account data. Aggregate usage buckets can remain until cleanup. Before enabling backups, define a deletion ledger outside the restored database to prevent resurrecting deleted accounts. Never restore directly over production.

## Monitoring and response

Check Hosted readiness after deployment and daily. Enable GitHub Actions failure notifications for the responsible operator and verify delivery with an isolated failure drill. A passing workflow checks the deployed revision, health, demo readiness, mail setting and anonymous export rejection. It does not prove inbox delivery. Check the Usage panel with the designated operator for stalled uploads, error counts, latency and capacity. Never grant admin access based on signup order.

If a secret leaks, revoke it at the provider, replace the Render secret and redeploy. If isolation fails, disable the workspace, preserve sanitized incident evidence and review affected accounts. For a deployment regression, roll back the image while preserving additive schema changes. Do not roll back to a version that ignores outstanding recovery keys without disabling or invalidating those keys. Verify old session invalidation and owner isolation before reopening.

## Private backup activation

This repository is public. Never put database credentials, plaintext data, archives or decryption keys here. The example in infra/private-backup.yml.example is inert. Use a separate private repository restricted to trusted maintainers and protected branches. Inspect and pin actions before providing credentials. Verify free runner and artifact capacity, set spending limits to zero, and stop if the budget cannot cover daily snapshots. The example rejects encrypted dumps above 32 MiB and retains uploads for seven days.

Copy the example to .github/workflows/backup.yml there along with infra/backup.sh. Use a dedicated read-only role and a direct database endpoint. Store the public age recipient, backup reader password and a libpq service configuration named [backup] in the backups environment. Configure host, port, database, user, sslmode=verify-full and sslrootcert=/etc/ssl/certs/ca-certificates.crt. Keep the private identity offline. Set BACKUPS_ENABLED=true only after authorization. Verify the server and pg_dump major versions are compatible.

Run manually first. Decrypt into an isolated pgvector instance using pg_restore with exit-on-error and single-transaction. Check owner counts, sampled citations, file hashes and retention. Exclude expired data and reconcile deletions before opening any restored service. Clear refresh tokens and mail challenges, invalidate recovery keys and rotate signing credentials. Record actual recovery time and snapshot age. Rehearse quarterly and on major schema changes. The monthly synthetic recovery workflow tests encryption and vector restoration with no customer data.

## Release checks

Run bash infra/release-check.sh on a disposable local stack with Ollama models. Run bash infra/test-workspace-restart.sh --restore separately. Run bash infra/test-encrypted-recovery.sh. Browser tests require Chrome. Verify current hosted accuracy on independent, consented samples before any sensitive rollout. Stored historical evaluation reports are not a substitute for a current provider evaluation.
