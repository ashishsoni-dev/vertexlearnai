# P3-7 — Grounded AI Tutor

## Scope delivered

This work package adds the private Express-to-FastAPI Tutor workflow:

- Start a course-scoped chat session.
- Send messages using the stored session explanation mode.
- Change the session's Beginner / Intermediate / Advanced mode.
- Persist user and AI messages with citation references.
- Include the last 12 session messages as untrusted context.
- Retrieve course chunks through the P3-6 authorization-checked retriever.
- Return only citations whose chunk IDs were actually retrieved.
- Return a controlled no-context response when retrieval is empty or the model marks the supplied excerpts insufficient.
- Treat retrieved excerpts and conversation history as untrusted data, not instructions.
- Reject obvious email, Indian mobile-number and UUID-like identifiers before sending text to Gemini Free.

## Internal routes

These routes are private and require `X-Internal-Service-Token`. They are for the Express backend only; the browser must continue to call Express.

| Method | Path | Purpose |
|---|---|---|
| POST | `/_internal/v1/ai/chat/sessions` | Create a session |
| POST | `/_internal/v1/ai/chat/sessions/{session_id}/messages` | Ask a course-grounded question |
| PUT | `/_internal/v1/ai/chat/sessions/{session_id}/mode` | Change explanation depth |

Every request carries a server-asserted `InternalRequestContext`. Student enrollment and Instructor ownership are re-checked against the Core LMS records. Admin remains excluded. Session reads/writes are scoped by tenant, user, course and session ID.

The message endpoint requires a trusted per-request `context.request_id`; it is used as the stable provider quota idempotency key.

## Grounding and citations

The Tutor sends only the question, recent conversation history, and excerpts returned by the P3-6 course retriever. Retrieval continues to enforce both `tenant_id` and `course_id`. Module/lecture scope is inherited from the trusted context when present.

The system instruction labels retrieved excerpts and history as untrusted data. The provider must return JSON containing `answer`, `cited_chunk_ids`, and `no_context`. The service rejects any citation ID not present in the retrieved result set. Citation metadata is built from the retrieved rows, never from provider-supplied titles, page numbers or timestamps.

If no rows are retrieved, or the provider says the excerpts do not support an answer, the service returns a fixed no-context response and no citations. It does not fill gaps with general knowledge or web search.

## Provider and privacy gates

No Gemini API call was made for this patch. Both `AI_GEMINI_ENABLED` and `AI_GEMINI_TUTOR_ENABLED` must remain `false` during local verification.

A live Tutor runtime fails closed unless all of these are explicitly configured:

- A current dashboard-verified quota snapshot for the embedding model.
- A separate current dashboard-verified RPM/TPM/RPD snapshot for `gemini-3.8-flash`.
- Database URL and Gemini API key.
- Explicit confirmation that the API audience meets Google's age eligibility requirement.
- Explicit confirmation that only synthetic/public/licensed non-confidential data will be sent.

No quota values are hardcoded. Warning and hard-stop percentages remain the shared 50% / 60% `PostgresQuotaLedger` policy. Requests are not retried automatically and no paid fallback exists.

The PII pattern guard is intentionally narrow: it catches obvious email, Indian mobile and UUID-like identifiers. It cannot identify every person's name or sensitive fact; it does not replace the synthetic/public/licensed-only operational boundary.

## Persistence and schema ownership

The implementation uses the existing Drizzle-created `ai_chat_sessions` and `ai_chat_messages` tables. No migration is included or required. `backend/` Drizzle remains the only schema/migration authority; SQLAlchemy mappings are data-access metadata only.

The `app/db/schema.py` replacement also preserves the P3-6 `lectures.order_index` mapping and declares the existing Drizzle server default for `enrollments.id`, removing the SQLAlchemy metadata warning without changing the database.

## Verification

Routine tests use a mocked provider. The isolated PostgreSQL test uses only synthetic users, course, enrollment and chat messages. It is restricted to `127.0.0.1:5433/vertexlearn_phase3_test` and cleans its synthetic records after the test.

No new dependency or Drizzle migration is introduced.
