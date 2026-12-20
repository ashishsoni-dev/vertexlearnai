# Phase 3 — AI service

This folder records the private AI service work and its handover into Phase 4. These notes are implementation history, not instructions to enable live providers.

Start with these documents:

- [Phase 3 hardening and closeout](P3-10-hardening-closeout.md) — final service review and known limits.
- [Phase 4 integration handover](P3-10-phase4-integration-handover.md) — the browser-to-Express-to-FastAPI boundary and privacy rules.
- [PRD traceability](P3-10-prd-traceability.md) — the AI requirements covered by the service.
- [Internal service API](../../../architecture/AI-SERVICE-OPENAPI.yaml) — the private FastAPI contract used by the backend.
- [Topic mastery specification](GAP-06-topic-mastery-spec.md) — the approved interpretation for mastery calculations.

The remaining `P3-*` files describe the individual service components and corrections made during development. Some test notes refer to earlier environments or Python versions; use the current root [testing guide](../../../testing/README.md) for today's commands.

Gemini remains disabled until account access, billing state, quotas, privacy and data-use checks are reverified. Do not expose FastAPI to the browser or public internet.
