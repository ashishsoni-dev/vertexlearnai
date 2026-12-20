const TEST_ACCESS_TOKEN = 'p4-e2e-mocked-session-token';

function makeUser(role) {
  const label = role.charAt(0).toUpperCase() + role.slice(1);
  return {
    id: `p4-e2e-${role}-user`,
    full_name: `P4 ${label} Fixture`,
    email: `${role}.p4-e2e@example.test`,
    avatar_url: null,
    role,
    roles: [role],
  };
}

/**
 * Mocks only browser auth/session API responses. All other API requests fail
 * closed so these UI-gate tests never depend on or mutate the backend.
 */
async function installApiBoundary(page, sessionUser) {
  await page.route('**/api/v1/**', async (route) => {
    const pathname = route.request().url().split('?')[0].replace(/^https?:\/\/[^/]+/, '');

    if (pathname.endsWith('/auth/refresh')) {
      if (!sessionUser) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'No test session.' } }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: TEST_ACCESS_TOKEN,
          token_type: 'Bearer',
          expires_in: 900,
          user: sessionUser,
        }),
      });
      return;
    }

    if (pathname.endsWith('/auth/me') && sessionUser) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: sessionUser }),
      });
      return;
    }

    if (pathname.endsWith('/auth/logout')) {
      await route.fulfill({ status: 204 });
      return;
    }

    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'E2E_BACKEND_DISABLED', message: 'Backend calls are disabled in this UI smoke test.' },
      }),
    });
  });
}

export async function mockAnonymousSession(page) {
  await installApiBoundary(page, null);
}

export async function mockRoleSession(page, role) {
  await installApiBoundary(page, makeUser(role));
}
