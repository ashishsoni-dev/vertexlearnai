# Private HLS Gateway — Phase 4 local proof

This directory contains a Cloudflare-Worker-compatible HLS authorization handler and Durable Object invocation meter. It is **not deployed** and has no production bindings configured.

## Required bindings when deployment is separately approved

- `MEDIA_TOKEN_SECRET`: the same unique secret configured as backend `MEDIA_PLAYBACK_TOKEN_SECRET`. Do not reuse the JWT or AI internal-service secret.
- `USAGE_METER`: Durable Object namespace bound to the exported `InvocationMeter` class. The Worker derives a fixed project-wide singleton ID (`vertexlearnai-worker-invocations-v1`) so concurrent requests share one atomic counter.
- `PRIVATE_MEDIA_ORIGIN`: private service binding to an origin adapter. Do not expose an object-storage bucket or permanent public object URL.
- `MEDIA_CACHE`: optional Cloudflare Cache API binding is not required; the Worker uses `caches.default` when available.
- `VERIFIED_INVOCATION_LIMIT`, `VERIFIED_USAGE_PERIOD_ID` and `VERIFIED_INVOCATION_BASELINE`: the provider-verified free-plan allowance, the exact provider reset-period identifier, and the account's already-consumed invocation count at the point this ledger starts (or the new period is configured). The period ID must match the provider-confirmed reset window; do not assume calendar-month resets. The Durable Object carries the verified baseline into its atomic period counter, warns at 50%, and denies origin/cache work at 60%. Do not use historical, estimated or assumed values. Reconcile against the provider dashboard before setting or changing any of these values; if usage cannot be reconciled, do not configure the Worker.
- `PLAYER_ALLOWED_ORIGINS`: comma-separated exact frontend origins. Wildcards are not accepted. CORS preflight requests count as Worker invocations.

Missing quota limit, reset-period ID, verified usage baseline, meter binding or meter state fails closed before cache/origin access. The Worker uses a three-minute scoped bearer token on every manifest, playlist and segment request. It never forwards the bearer token to the private origin. The 60% guard stops cache and private-origin work after the incoming edge request has already invoked the Worker; it is not an account-level circuit breaker for incoming Worker or Durable Object requests. Those request categories must be separately reconciled with provider quotas and an independent upstream hard stop before any deployment.

## Private origin contract

The `PRIVATE_MEDIA_ORIGIN` service binding receives a request such as:

`/private/{tenantId}/courses/{courseId}/lectures/{lectureId}/{relativeAssetPath}`

It must resolve that resource using a private server-side mapping and return the requested HLS asset. This Phase 4 patch does not implement an OCI adapter, generate HLS files, or write objects. Do not point this binding at a public bucket or user-controlled URL.

## Local verification commands

From the repository root, type-check the Worker and Durable Object source with the project's installed TypeScript compiler:

`backend\node_modules\.bin\tsc.cmd --noEmit -p media-worker\tsconfig.json`

The backend's `npm test` also runs the local Worker-handler and token tests from `backend/tests/`.

## Local test coverage

The backend's `npm test` includes local Worker-handler tests using in-memory meter, cache and private-origin fakes. These tests cover token verification, tenant/course/lecture scoping, authorization before cache/origin, cache-key isolation, range bypass, CORS origin checks, 50% warnings and the 60% stop. They do not prove Cloudflare account quotas, deployed binding configuration or live Worker behavior.
