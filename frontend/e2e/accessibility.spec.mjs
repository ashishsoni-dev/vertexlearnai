import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { mockAnonymousSession, mockRoleSession } from './helpers/session.mjs';

const WCAG_21_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectWcag21AaClean(page, path) {
  await mockAnonymousSession(page);
  await page.goto(path);

  const results = await new AxeBuilder({ page }).withTags(WCAG_21_AA_TAGS).analyze();
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    description: violation.description,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      summary: node.failureSummary,
    })),
  }));

  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
}

test('public home page has no automated WCAG 2.1 A/AA violations', async ({ page }) => {
  await expectWcag21AaClean(page, '/');
});

test('login page has no automated WCAG 2.1 A/AA violations', async ({ page }) => {
  await expectWcag21AaClean(page, '/login');
});


const workspaceRoutes = [
  ['student', '/student/dashboard'],
  ['instructor', '/instructor/dashboard'],
  ['admin', '/admin/dashboard'],
];

for (const [role, path] of workspaceRoutes) {
  test(`${role} workspace dashboard has no automated WCAG 2.1 A/AA violations in the mocked API-failure state`, async ({ page }) => {
    await mockRoleSession(page, role);
    await page.setViewportSize({ width: 1365, height: 900 });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(WCAG_21_AA_TAGS).analyze();
    const violations = results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      description: violation.description,
      nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
    }));
    expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
  });
}


test('Instructor course authoring form has no automated WCAG 2.1 A/AA violations', async ({ page }) => {
  await mockRoleSession(page, 'instructor');
  await page.setViewportSize({ width: 1365, height: 900 });
  await page.goto('/instructor/courses/new');
  await expect(page.getByRole('heading', { name: 'Create a course' })).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(WCAG_21_AA_TAGS).analyze();
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    description: violation.description,
    nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
  }));
  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
});

test('mobile workspace navigation traps focus, closes with Escape and restores focus to its trigger', async ({ page }) => {
  await mockRoleSession(page, 'student');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/student/dashboard');

  const openButton = page.getByRole('button', { name: 'Open navigation' });
  await expect(openButton).toBeVisible();
  await openButton.click();

  const drawer = page.getByRole('dialog', { name: 'Student workspace navigation' });
  await expect(drawer).toBeVisible();
  const firstLink = drawer.getByRole('link').first();
  const lastLink = drawer.getByRole('link').last();

  await expect(firstLink).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(lastLink).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(firstLink).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(drawer).not.toBeVisible();
  await expect(openButton).toBeFocused();
});


test('Admin course review dialog has an accessible name, no axe violations and a complete keyboard focus loop', async ({ page }) => {
  await mockRoleSession(page, 'admin');
  await page.route('**/api/v1/admin/courses/pending*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        courses: [{
          id: '8a7b6c5d-4e3f-4210-9abc-def012345678',
          title: 'Synthetic accessibility review course',
          description: 'Synthetic course used only to exercise the Admin review dialog.',
          category: 'Development',
          difficulty: 'beginner',
          price: 0,
          instructor_name: 'P4 Synthetic Instructor',
          instructor_email: 'p4-e2e-instructor@example.test',
          submitted_at: '2026-12-03T00:00:00.000Z',
          created_at: '2026-12-03T00:00:00.000Z',
        }],
        pagination: { page: 1, limit: 20, total: 1, total_pages: 1 },
      }),
    });
  });

  await page.setViewportSize({ width: 1365, height: 900 });
  await page.goto('/admin/courses/pending');
  const card = page.locator('.admin-approval-card').filter({ hasText: 'Synthetic accessibility review course' });
  const trigger = card.getByRole('button', { name: 'Approve course', exact: true });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Review course submission' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-describedby', 'admin-modal-description');
  const closeButton = dialog.getByRole('button', { name: 'Close dialog' });
  const approveButton = dialog.getByRole('button', { name: 'Approve course', exact: true });
  await expect(closeButton).toBeFocused();

  const results = await new AxeBuilder({ page }).withTags(WCAG_21_AA_TAGS).analyze();
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    description: violation.description,
    nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
  }));
  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);

  await page.keyboard.press('Shift+Tab');
  await expect(approveButton).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});
