# P4-4B — Student AI Tutor Frontend Integration

## Scope

Connect the existing Student AI Tutor screen to the authenticated Express API. This checkpoint covers course-scoped session creation and history, stored messages, explicit explanation mode, optional module/lecture context, verified citation display, no-context feedback, and safe API error states.

## Browser-to-API routes

The browser uses the existing Axios client (`/api/v1`) and never calls FastAPI or Gemini directly.

| Method | Express path | Frontend action |
|---|---|---|
| GET | `/api/v1/enrollments/me` | Populate the course selector from the authenticated Student's enrollments |
| GET | `/api/v1/courses/:courseId` | Load real module and lecture IDs/titles for optional source scope |
| GET | `/api/v1/ai/chat/sessions?course_id=:courseId` | Load up to 50 sessions for the current account and course |
| POST | `/api/v1/ai/chat/sessions` | Create a server-owned conversation with an explicit mode |
| GET | `/api/v1/ai/chat/sessions/:sessionId` | Load the stored session and up to 200 recent messages |
| POST | `/api/v1/ai/chat/sessions/:sessionId/messages` | Send the user message and optional module/lecture IDs |
| PUT | `/api/v1/ai/chat/sessions/:sessionId/mode` | Persist an explicit Beginner/Intermediate/Advanced mode |

## Behaviour and safeguards

- Course choices originate only from `/enrollments/me`; local fixture courses and sample conversations have been removed from the Tutor page.
- Module/lecture selectors use IDs returned by the public course detail API. Express independently verifies each selected resource belongs to the session course.
- Session history/messages are loaded from the server. The browser does not persist chat transcripts.
- The frontend sends only `course_id`, `mode`, `message`, and optional module/lecture IDs. It never sends tenant/user/role claims or trusted request IDs.
- Existing Axios memory-token and refresh-cookie behaviour is reused. Browser requests go only to Express.
- Citations are rendered only from complete source records returned in stored message metadata. Invalid/incomplete citation entries are discarded. Lecture links use the real server lecture ID.
- A live `no_context` response is surfaced as a source-availability notice. It is not inferred from an empty citation list.
- A returned `recommended_mode` is displayed as advisory only; it does not override the user's explicit mode.
- New session/message/mode operations surface the shared 401/403/429/503-safe messages. There are no automatic retries.
- Unsupported demo tools, fabricated sample answers, fake source labels, local transcript clearing, and non-persisted demo history have been removed from this page.
- AI tools beyond Tutor chat (summary, study plan, flashcards, AI quiz draft) remain for their later Express integrations. FR-A4 stays blocked for real learner quiz histories.
- No Gemini flag, provider setting, quota, database schema, migration, dependency, or payment setting is changed.

## Verification

Seven focused tests cover mode validation/labels, date handling, citation validation/location formatting, and history labels. Run the complete frontend checks from `vertexlearnai/frontend` using the project's Node 24 environment:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
```

The expected cumulative frontend test count is 109 (102 previous + 7 new).
