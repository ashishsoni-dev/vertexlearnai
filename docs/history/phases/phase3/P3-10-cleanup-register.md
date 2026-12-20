# P3-10 Repository Cleanup Register

The active Drizzle migration chain is `backend/drizzle/` and is the only configured migration source. The two `backend/drizzle_review_*` folders are abandoned review copies explicitly superseded by the active chain and are not referenced by `backend/drizzle.config.ts`. The root patch-instruction files are delivery artefacts, not application source. The AI-service patch-note files have their corresponding durable work records in `docs/phase3/`. The P2-2 patch manifest and P2-10 draft audit are superseded by the P2-10 release handover.

Delete only the exact legacy paths listed below. Preserve `backend/drizzle/`, `backend/drizzle/meta/`, `docs/phase2/P2-10-release-handover.md`, all active source, all current phase documentation and lockfiles. Do not delete `.venv`, `node_modules` or any `.env` file as part of this source cleanup.

```cmd
cd /d "PATH\TO\vertexlearnai"
if exist backend\drizzle_review_old rmdir /s /q backend\drizzle_review_old
if exist backend\drizzle_review_v1_3 rmdir /s /q backend\drizzle_review_v1_3
for %F in (P3-7_PATCH_INSTRUCTIONS.md PATCH_FILES.txt PATCH_INSTRUCTIONS.md PATCH_INSTRUCTIONS.txt PATCH_MANIFEST.txt PATCH_NOTES.md) do @if exist "%F" del /q "%F"
for %F in (ai-service\P3-5A_PATCH_NOTES.md ai-service\P3-5B_PATCH_NOTES.md ai-service\P3-7_PATCH_NOTES.md ai-service\P3-8_PATCH_NOTES.md ai-service\P3-9_PATCH_NOTES.md docs\phase2\P2-10-source-audit-report-draft.md docs\phase2\P2-2-patch-manifest.md) do @if exist "%F" del /q "%F"
```

After execution, check the active migration directory and confirm that only migrations `0000` through `0007` plus Drizzle metadata remain. Do not generate or apply a new schema migration for the transcription adapter; it adds no shared database tables. Run the `for %F ...` commands directly in interactive CMD; double the `%` signs only if placing them in a `.bat` file.
