import { test, expect } from '@playwright/test';
import { mockAnonymousSession, mockRoleSession } from './helpers/session.mjs';

const roleRoutes = {
  student: '/student/dashboard',
  instructor: '/instructor/dashboard',
  admin: '/admin/dashboard',
};

test('a visitor is redirected to sign in before opening a protected workspace', async ({ page }) => {
  await mockAnonymousSession(page);
  await page.goto('/student/dashboard');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back', exact: true })).toBeVisible();
});

for (const [role, path] of Object.entries(roleRoutes)) {
  test(`${role} session sees a Dashboard link to its own workspace`, async ({ page }) => {
    await mockRoleSession(page, role);
    await page.goto('/');

    const dashboardLink = page.getByRole('link', { name: 'Dashboard', exact: true });
    await expect(dashboardLink).toBeVisible();
    await expect(dashboardLink).toHaveAttribute('href', path);
    await dashboardLink.click();
    await expect(page).toHaveURL(new RegExp(`${path.replaceAll('/', '\\/')}$`));
  });

  test(`${role} mobile menu includes its own Dashboard link`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRoleSession(page, role);
    await page.goto('/');
    await page.getByRole('button', { name: 'Open navigation menu' }).click();

    const dashboardLink = page.getByRole('link', { name: 'Dashboard', exact: true });
    await expect(dashboardLink).toBeVisible();
    await expect(dashboardLink).toHaveAttribute('href', path);
    await dashboardLink.click();
    await expect(page).toHaveURL(new RegExp(`${path.replaceAll('/', '\\/')}$`));
  });

  test(`${role} session can open its own workspace route`, async ({ page }) => {
    await mockRoleSession(page, role);
    await page.goto(path);

    await expect(page).toHaveURL(new RegExp(`${path.replaceAll('/', '\\/')}$`));
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  });

  for (const [otherRole, otherPath] of Object.entries(roleRoutes)) {
    if (otherRole === role) continue;

    test(`${role} session cannot open the ${otherRole} workspace`, async ({ page }) => {
      await mockRoleSession(page, role);
      await page.goto(otherPath);

      await expect(page.getByRole('heading', {
        name: 'This workspace is not assigned to your account',
      })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Open your workspace' }))
        .toHaveAttribute('href', roleRoutes[role]);
    });
  }
}
