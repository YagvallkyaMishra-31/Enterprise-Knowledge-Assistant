# Enterprise Knowledge Assistant delivery plan

## Release goal

A visitor can open a public URL while the developer laptop is off, ask a question about a fictional company, inspect the supporting policy and see a refusal for a missing fact. Keep the full local product usable offline with Ollama and private documents. No payment method, paid upgrades, trial credits, automatic failover to a paid API or artificial keep-alive traffic.

## Delivery sequence and acceptance gates

1. **13.5–13.6 · Provider boundary.** Keep local defaults. Make hosted mode explicit, validate credentials at startup, never mix embedding spaces, keep keys on the server, and test provider errors, malformed vectors, stream completion, grounding and refusal. No silent local-to-cloud fallback.
2. **13.7 · Hosting trial.** Package Caddy, React, Spring and loopback FastAPI together for a single free web service. Use a dedicated Neon database with TLS and pgvector. Test the image at 512 MiB with constrained CPU, restart it and confirm the synthetic index survives. Measure cold start and warm response latency on the actual host before choosing a client SLA.
3. **13.8 · Quality.** Compare the two modes on identical fixtures using independent local judging. Calibrate BGE distance on development data, then freeze it before testing a held-out set. Record valid counts, attribution errors, refusals, timeouts, cost and latency separately. Reject unsupported answers on the release probes. Never reuse Nomic scores for BGE.
4. **14–15 · Tests and safeguards.** Exercise guest limits, concurrent requests, provider 429, DB loss, interrupted SSE, failed auth, cross-user 404s and migration from the current schema. Restrict public queries to the sample handbook. Require consent before processing typed questions. Require a separate review before accepting any visitor document. Rotate all keys, check logs for content and tokens, review provider retention and verify free-only account settings.
5. **16–17 · Staging and release.** Provision only free resources after the owner authorizes publication. Verify HTTPS and all routes with the Mac disconnected. Check limits in provider dashboards. Attach a recorded walkthrough for cold starts and exhausted quotas. Release a pinned, tested commit. Roll back the app to the previous image on errors, preserving the database and the additive migrations. Disable public traffic first if privacy or billing is in doubt.
6. **18–20 · Operations and refinement.** Track anonymous request counts, error ratios, p50/p95, latency to first text and quota headroom. Test restore and deletion. Improve answer completeness and calibration with multiple document types, an independent judge and manual review. Add opt-in cloud uploads only after durable storage, access controls, consent, expiry and deletion are proven. Keep unrestricted uploads local meanwhile.

## Decisions

The first public release is a sample-only demo. A single origin avoids CORS, a second web-service allocation and public exposure of the internal API. Separate processes preserve the Java/Python REST contract. If the free instance fails the memory or latency gate, keep the demo unpublished and reassess hosting. Do not silently switch to paid compute. A separate static site can later host the walkthrough without changing the API.

Check limits before launch at [Render](https://render.com/docs/free), [Neon](https://neon.com/pricing), [Groq](https://console.groq.com/docs/rate-limits) and [Cloudflare](https://developers.cloudflare.com/workers-ai/platform/pricing/). Free tiers can sleep, throttle or suspend. This scope is a public evaluation environment with no uptime guarantee.
