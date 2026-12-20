# P4-6 — Notification and email integration proof

**Phase:** P4 — System Integration & Testing\
**Scope:** Authenticated in-app notifications and local BullMQ-to-Mailpit delivery only\
**External email:** Gmail/production SMTP is disabled and not verified

## Implemented path

- The notification centre reads the authenticated Express notification API and displays persisted user-scoped records.
- Express persists in-app notifications and enqueues email delivery through BullMQ.
- The queue uses deterministic notification job identities, bounded attempts and exponential backoff.
- Queue enqueue errors do not remove the persisted in-app notification. SMTP delivery failures reject the job so BullMQ can retry.
- Worker and queue logs retain safe job metadata and avoid logging message bodies, credentials or tokens.
- P4 tests use only loopback Mailpit and synthetic recipient data.

## Owner-run verification evidence

The owner supplied these results from the isolated P4 environment:

- The guarded database/API run completed **26/26 tests**, including notification and Mailpit integration coverage.
- A separate Supertest integration run completed **5/5 tests**.
- `tests/integration/queue-retry.test.ts` completed **1/1 test**. The actual local BullMQ worker received a deliberately failed synthetic notification-email attempt, retried it, and completed delivery successfully. The test also checked the configured retry/attempt behavior and duplicate enqueue identity.

These results establish local queue retry and Mailpit behavior for the executed tests. They do not establish connectivity, deliverability or quotas for Gmail or any external SMTP provider.

## Local-only boundary

- Mailpit SMTP: `127.0.0.1:1026`.
- Mailpit UI/API: `127.0.0.1:8026`.
- No Gmail host, production credential, external SMTP test or provider API call is configured by this proof.
- No recipient data other than synthetic test accounts is used.

## Not established / remains blocked

Production Gmail plan, current message/recipient quotas, reset window, billing state, authentication method and outbound SMTP reachability are not verified. Do not enable external email in P4. A future activation requires current provider verification, the zero-spend controls and a dedicated P5 configuration decision.
