# P5-03B3A - BullMQ attempt-context compatibility fix

**Status:** Local source correction applied. The backend build passed on 19 December 2026.

## Finding

The platform job processor requires `attemptsMade` to be a non-negative integer. Two established local ingestion-worker tests construct lightweight BullMQ Job fixtures that omit this runtime field.

The BullMQ adapter previously forwarded `undefined`, so the shared processor rejected the job before the synthetic fixture identity checks could run.

## Correction

- The BullMQ adapter maps only a missing (`null` or `undefined`) `attemptsMade` value to `0`, representing the first attempt.
- An explicitly supplied negative, fractional, non-finite or otherwise invalid value is still passed through and rejected by `processPlatformJobEnvelope`.
- Existing ingestion-worker fixtures intentionally continue omitting `attemptsMade`, so the regression remains covered by the relevant tests.
- The existing BullMQ job-processing and validation behavior is preserved.

## Verification

Run from `backend/` using the project's Node.js 24 environment:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

The backend build passed during the repository cleanup on 19 December 2026. The complete test, typecheck and lint results should be confirmed separately before release.
