# Release checks, 17 December 2026

## Scope

The public service only accepts four sample questions. The private stack uses local Ollama and separate storage. No customer documents were used.

| Check | Evidence | Result |
| --- | --- | --- |
| Hosted idle recovery on 3787aef | [GitHub runner](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/runs/50058973646) | After a 20-minute delay, health and index checks took 83 seconds and browser checks took 23 seconds. |
| Streaming fixes on baa7d3d | [CI](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/runs/50061521644) | Java, Python and frontend jobs passed. Local counts were 8 Java, 11 Python and 8 Node tests. |
| Container publishing | [GitHub Actions](https://github.com/YagvallkyaMishra-31/Enterprise-Knowledge-Assistant/actions/runs/50061642767) | All three component builds passed in a 2 minute 12 second run. |
| Guest isolation | Local Docker trial with 512 MiB limit | All three policy answers matched the expected filename and passage. Refusal had no citation. A fourth question returned 429. Guest history contained zero rows. |
| Private account isolation | Two fresh runs of bash infra/test-private.sh | Invalid or absent authentication returned 401. Cross-owner documents and chats returned 404. The owner received a complete answer with a page 3 citation, stored once. |

## Reproduction and limits

Use the [setup guide](CLOUD_SETUP.md) to run the browser checks. Wait at least one minute between runs. Record the live Render revision separately from the workflow revision because deployments are manual.

The idle check runs outside the developer laptop. It cannot establish the laptop's physical power state. One observed recovery time does not establish a latency percentile. The three factual checks and one refusal do not measure general retrieval quality. Keep the hosted threshold provisional pending a held-out evaluation.

## Retrieval probes and session rotation

On 17 December 2026 the hosted service at baa7d3d and the local Docker candidate with migration V5 both passed three factual checks with exact source text and one refusal without sources. Run `node frontend/tests/retrieval.mjs` against the local sample or append `--hosted` for Render. Each invocation consumes four accepted questions. Use a fresh minute for each run against the same server.

| Question | Local Nomic distance | Hosted BGE distance | Local completion (ms) | Hosted completion (ms) |
| --- | ---: | ---: | ---: | ---: |
| Paid leave | 0.1983 | 0.2389 | 312 | 1507 |
| Meal allowance | 0.1742 | 0.1520 | 303 | 1115 |
| Travel approval | 0.1743 | 0.1867 | 245 | 922 |
| Unrelated question | No citation | No citation | 41 | 408 |

Each cell records one request. Distances belong to different embedding spaces. A refusal hides the candidate distances, so these results cannot establish the best cutoff or a general hallucination rate. Keep the threshold provisional at 0.40 pending an independent labeled evaluation.

### Private deployment upgrade

Before upgrading a private database, take a tested backup and stop old token writers. Flyway V5 converts existing refresh tokens to SHA-256 digests and requires digest format on future writes. Existing clients still present their original tokens. A disposable PostgreSQL 16 upgrade from V4 retained the matching digest and expiry of the synthetic legacy token. Older application versions cannot write to the migrated token table. Roll forward with a compatible build or restore the matching backup in a controlled maintenance window.

The browser keeps credentials in memory and clears the session at access-token expiry. Logout requests server-side refresh revocation. If the network is unavailable, local sign-out still occurs but revocation is unconfirmed. Issued access tokens remain valid until expiration. No private login or upload routes are enabled on the public service.

## Workspace acceptance

Run `node frontend/tests/workspace.mjs --disabled` against the combined container without the invitation setting. Then enable the digest, store the matching code in the ignored owner-only file `.workspace-private/invitation.txt`, and run the same command without flags. For the live service use `--hosted` instead. This consumes one registration, upload and question using synthetic data. Check for a cited 24-day answer, removal of the cited history and rejection of the deleted account token. Verify the public handbook separately.
