# P4-5C — Private HLS authorization and local gateway proof

**Status:** Local code-level proof exercised by the P4 test suite; external provider/deployment proof remains blocked.\
**Phase boundary:** P4 local verification only. No Worker deployment or external provider operation is included.

## Verified local behavior

The backend and Worker-compatible handler contain the following controls, exercised by local tests using fake cache, usage-meter and private-origin bindings:

- Student playback-token issuance checks authenticated role, approved-course/lecture relationship and enrollment before issuing a short-lived lecture-scoped token.
- The HLS handler validates the token on every request before cache or private-origin access.
- Cache identity is scoped by tenant, course, lecture and normalized asset path; bearer tokens and query strings are not cache-key inputs.
- Safe HLS/media paths and methods are enforced. Invalid path/range inputs are rejected before origin access.
- Single byte-range requests bypass cache and are forwarded to the private service binding.
- Exact player origins are allowlisted; wildcard CORS is not used.
- The local usage-meter implementation includes atomic accounting, 50% warning and 60% hard-stop behavior and fails closed when its quota baseline is missing or stale.

The owner-reported P4 DB/API integration suite passed 26 tests. The acceptance evidence register records the broader HLS, playback-token and quota-test limitations; this proof is local code behavior, not external provider evidence.

## Not verified and still blocked

- No Cloudflare Worker is deployed; no Durable Object namespace is provisioned or bound.
- No OCI Object Storage bucket, private origin binding or actual private object retrieval is configured or tested against a provider account.
- No real HLS packaging/transcoding/upload pipeline or actual browser-playable media URL is established.
- GAP-12 remains unresolved. Real browser uploads and object-storage writes stay disabled.
- Provider account plan, billing state, invocation allowance, reset period and consumed usage have not been independently verified. Do not set quota environment values using assumed or historical values.
- Local fakes do not prove Cloudflare cache semantics, provider billing behavior, private-origin isolation in a deployed environment or upstream request accounting.

## P4 safety decision

Keep this boundary disabled for live use. Do not deploy or enable the Worker, OCI storage or real uploads to make a test pass. Any future P5 activation requires fresh account-plan/quota review, private-origin security proof, the approved upload policy and the 50%/60% fail-closed safeguards.
