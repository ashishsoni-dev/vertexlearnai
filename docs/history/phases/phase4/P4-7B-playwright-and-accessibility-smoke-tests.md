# P4-7B / P4-7E — Playwright and accessibility verification

**Status:** Local browser and accessibility checks have owner-run passing results. This is not a WCAG certification or full production E2E certification.

## Browser test coverage

The owner supplied the following Windows test results:

- The Playwright role-gate command passed **16/16 tests**. It checks visitor protection, Student/Instructor/Admin Dashboard links, mobile-menu Dashboard links, each role's own workspace route and denial of the other roles' workspaces. The role-gate helper uses synthetic/mocked session responses; this suite is specifically frontend route/navigation coverage.
- A separate backend-backed Playwright workflow passed **1/1 test** against the isolated P4 backend and synthetic P4 accounts. It exercised Instructor course creation, Admin approval, Student discovery/enrollment, lesson launch/player navigation and the session flow. This is one integrated workflow, not every possible PRD journey.

## Automated accessibility coverage

The owner supplied **8/8 passing accessibility/keyboard checks**, covering representative public, login, workspace, Instructor course-authoring and Admin course-review states. The workspace axe scans include mocked API-failure states where specified in the test suite. Keyboard focus behavior for workspace navigation and the Admin review dialog was also exercised.

## Manual accessibility review

On 4 December 2026, the owner confirmed that manual keyboard navigation and colour-contrast checks were satisfactory.

At the time this P4-7B record was prepared, the Windows Narrator review was still awaiting a result. A later owner update on 4 December 2026 confirmed that the Windows Narrator review was completed successfully. This later result is owner-reported and does not constitute an independent screen-reader audit or WCAG certification.

The keyboard and contrast results are owner-reported checks, not an independent WCAG certification.

## Run commands

From `frontend/` in the owner’s P4 environment:

```powershell
npm run test:e2e
npm run test:a11y
```

The separate backend-backed course lifecycle workflow should be run using the project’s documented P4 E2E test instructions and the isolated backend environment. Do not substitute mocked role-gate tests for it.

## Limitations

- The 16 role-gate tests use mocked sessions and do not by themselves prove Express authentication or database persistence.
- The separate real-backend E2E test covers one primary course lifecycle only.
- Automated axe checks and the owner-confirmed keyboard/contrast/Narrator reviews do not constitute independent WCAG 2.1 AA certification or an exhaustive audit.
- No live provider or production service is used by these tests.
