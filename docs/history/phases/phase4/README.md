# Phase 4 — Integration and testing

Phase 4 connects the frontend, Core LMS API, private AI service and background jobs. It also records the local test evidence and what still needs proof before release.

## Current status

Use these two documents for the current project state:

- [P4-7G acceptance evidence register](../../../testing/ACCEPTANCE-EVIDENCE.md) — owner-run tests, skipped checks, limitations and unresolved items.
- [P4-8 closeout and Phase 5 handover](P4-8-final-closeout-and-handover.md) — the conditional closeout and the work reserved for deployment.

## Supporting records

- [Browser and accessibility checks](P4-7B-playwright-and-accessibility-smoke-tests.md)
- [AI retrieval security test](P4-7C-rag-security-test.md)
- [Synthetic load-test data](P4-7F-load-test-fixture.md)
- [Local catalogue load test](P4-7F-local-load-test.md)
- [HLS authorization proof](P4-5C-hls-gateway-proof.md)
- [Notification and Mailpit proof](P4-6-notification-email-proof.md)

The earlier `P4-1` through `P4-6` notes record individual implementation steps. Their original status lines are historical, not a replacement for the latest evidence register.

Phase 4 does not authorize production hosting, live provider use, real uploads or storage writes. Those items remain subject to their documented decisions and Phase 5 gates.
