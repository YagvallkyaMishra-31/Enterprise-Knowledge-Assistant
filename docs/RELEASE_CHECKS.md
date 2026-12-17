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
