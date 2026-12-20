import { test, expect } from '@playwright/test';

const TEST_PASSWORD = 'P4-Only-Integration-Test!2026';
const accounts = {
  student: 'p4-e2e-student@example.test',
  instructor: 'p4-e2e-instructor@example.test',
  admin: 'p4-e2e-admin@example.test',
};

// Navigate within the existing React Router session. Full page.goto() calls
// remount AuthSessionBootstrap and consume the shared 10/min/IP auth budget.
async function navigateSpa(page, path) {
  await page.evaluate((targetPath) => {
    window.history.pushState({}, '', targetPath);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function loginAs(browser, role) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Welcome back', exact: true })).toBeVisible();

  const loginResponsePromise = page.waitForResponse((response) =>
    response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST',
  );
  await page.getByLabel('Email address').fill(accounts[role]);
  await page.locator('input[autocomplete="current-password"]').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const loginResponse = await loginResponsePromise;
  expect(loginResponse.status(), `${role} login should be accepted by the P4 API`).toBe(200);
  const payload = await loginResponse.json();
  expect(payload.user.role).toBe(role);
  expect(payload.user.roles).toContain(role);
  await expect(page).toHaveURL(new RegExp(`/${role}/dashboard$`));
  return { context, page, token: payload.access_token, user: payload.user };
}

test('real P4 backend: Instructor authors a course, Admin approves it, Student discovers it', async ({ browser }) => {
  const runTime = new Date().toISOString().slice(11, 19);
  const title = `P4 Learning Workflow Test Course (${runTime} UTC)`;
  let instructor;
  let admin;
  let student;

  try {
    // Instructor: create a persistent course, module and lesson through Express.
    instructor = await loginAs(browser, 'instructor');
    const { page: instructorPage } = instructor;
    await navigateSpa(instructorPage, '/instructor/courses/new');
    await expect(instructorPage.getByRole('heading', { name: 'Create a course' })).toBeVisible();
    await instructorPage.getByLabel('Course title').fill(title);
    // Scope the native selects to the first course-details form. The global
    // search combobox also contains the word "categories" in its aria-label,
    // so an unscoped getByLabel('Category') is ambiguous in strict mode.
    const courseDetailsForm = instructorPage.locator('.live-course-main > .live-course-panel').first().locator('.live-course-form-grid');
    await courseDetailsForm.locator('label').filter({ hasText: /^Category/ }).locator('select').selectOption('Development');
    await courseDetailsForm.locator('label').filter({ hasText: /^Difficulty/ }).locator('select').selectOption('beginner');
    await instructorPage.getByLabel('Description').fill('Synthetic P4 integration test course; no learner or private source material.');
    await instructorPage.getByRole('button', { name: 'Add module' }).click();
    await instructorPage.getByLabel('Module title').fill('P4 Test Module');
    await instructorPage.getByRole('button', { name: 'Add lesson' }).click();
    await instructorPage.getByLabel('Lesson title').fill('P4 Test Lesson');
    await instructorPage.getByLabel('Duration (minutes:seconds)').fill('04:00');

    const createCourseResponsePromise = instructorPage.waitForResponse((response) =>
      response.url().includes('/api/v1/courses') && response.request().method() === 'POST',
    );
    await instructorPage.getByRole('button', { name: 'Create course', exact: true }).click();
    const createCourseResponse = await createCourseResponsePromise;
    expect(createCourseResponse.status()).toBe(201);
    const createdCourse = await createCourseResponse.json();
    const courseId = createdCourse.course?.id;
    expect(courseId).toMatch(/^[0-9a-f-]{36}$/i);
    await expect(instructorPage.getByText(/Course and supported curriculum metadata saved\. Current status: Pending review\./)).toBeVisible();

    // Admin: retrieve the instructor's pending submission and approve it.
    admin = await loginAs(browser, 'admin');
    const { page: adminPage } = admin;
    const pendingResponsePromise = adminPage.waitForResponse((response) =>
      response.url().includes('/api/v1/admin/courses/pending') && response.request().method() === 'GET',
    );
    await navigateSpa(adminPage, '/admin/courses/pending');
    const pendingResponse = await pendingResponsePromise;
    expect(pendingResponse.status()).toBe(200);
    const courseCard = adminPage.locator('.admin-approval-card').filter({ hasText: title });
    await expect(courseCard).toBeVisible();
    await courseCard.getByRole('button', { name: 'Approve course', exact: true }).click();
    const approveResponsePromise = adminPage.waitForResponse((response) =>
      response.url().includes(`/api/v1/courses/${courseId}/approve`) && response.request().method() === 'POST',
    );
    await adminPage.getByRole('dialog').getByRole('button', { name: 'Approve course', exact: true }).click();
    const approveResponse = await approveResponsePromise;
    expect(approveResponse.status()).toBe(200);
    await expect(adminPage.locator('.admin-approval-card').filter({ hasText: title })).toHaveCount(0);

    // Student: discover the now-approved course through the public catalogue.
    student = await loginAs(browser, 'student');
    const { page: studentPage, token } = student;
    const studentDenied = await student.context.request.get('http://127.0.0.1:4000/api/v1/admin/users?page=1&limit=1', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(studentDenied.status(), 'Student token must not access the Admin API').toBe(403);

    const catalogResponsePromise = studentPage.waitForResponse((response) =>
      response.url().includes('/api/v1/courses') && response.request().method() === 'GET',
    );
    await navigateSpa(studentPage, '/courses');
    const catalogResponse = await catalogResponsePromise;
    expect(catalogResponse.status()).toBe(200);
    await expect(studentPage.getByText(title, { exact: true })).toBeVisible();
    await expect(studentPage.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    await expect(studentPage.getByRole('link', { name: 'Log In', exact: true })).toHaveCount(0);
    await expect(studentPage.getByRole('link', { name: /Get Started/ })).toHaveCount(0);

    // Student: open the approved course, enroll through the UI and verify the saved enrollment.
    const courseDetailsResponsePromise = studentPage.waitForResponse((response) =>
      response.url().includes(`/api/v1/courses/${courseId}`) && response.request().method() === 'GET',
    );
    await studentPage.getByRole('link').filter({ hasText: title }).click();
    const courseDetailsResponse = await courseDetailsResponsePromise;
    expect(courseDetailsResponse.status()).toBe(200);
    const enrollButton = studentPage.getByRole('button', { name: 'Enroll in free course', exact: true });
    await expect(enrollButton).toBeEnabled();

    const enrollResponsePromise = studentPage.waitForResponse((response) =>
      response.url().includes(`/api/v1/courses/${courseId}/enroll`) && response.request().method() === 'POST',
    );
    const enrollmentsRefreshPromise = studentPage.waitForResponse((response) =>
      response.url().includes('/api/v1/enrollments/me') && response.request().method() === 'GET',
    );
    await enrollButton.click();
    const enrollResponse = await enrollResponsePromise;
    expect(enrollResponse.status()).toBe(201);
    const enrollmentsRefresh = await enrollmentsRefreshPromise;
    expect(enrollmentsRefresh.status()).toBe(200);
    await expect(studentPage.getByRole('link', { name: /Continue learning/ })).toBeVisible();

    // The enrolled Student can open Curriculum and launch a specific lesson.
    await studentPage.getByRole('tab', { name: 'Curriculum', exact: true }).click();
    const startLessonLink = studentPage.getByRole('link', { name: 'Start lesson P4 Test Lesson', exact: true });
    await expect(startLessonLink).toBeVisible();
    await startLessonLink.click();
    await expect(studentPage).toHaveURL(new RegExp(`/student/courses/${courseId}/learn\\?lesson=`));
    await expect(studentPage.getByRole('heading', { name: 'P4 Test Lesson', exact: true })).toBeVisible();

    // My Courses provides a direct Continue Learning path to the same player.
    await navigateSpa(studentPage, '/student/courses');
    await expect(studentPage.getByRole('heading', { name: 'My courses', exact: true })).toBeVisible();
    await expect(studentPage.getByText(title, { exact: true })).toBeVisible();
    // Earlier successful P4 test runs intentionally remain in this isolated
    // database. Scope the action to the course created by this run instead of
    // assuming that the Student has only one enrolled course.
    const studentCourseCard = studentPage.locator('.student-my-course-card').filter({ hasText: title });
    await expect(studentCourseCard).toHaveCount(1);
    const continueLearningLink = studentCourseCard.getByRole('link', { name: 'Continue learning', exact: true });
    await expect(continueLearningLink).toBeVisible();
    await continueLearningLink.click();
    await expect(studentPage).toHaveURL(new RegExp(`/student/courses/${courseId}/learn$`));
    await expect(studentPage.getByRole('heading', { name: 'P4 Test Lesson', exact: true })).toBeVisible();
    await navigateSpa(studentPage, '/student/courses');

    // Refresh the student page to prove the session can be restored from its HttpOnly cookie.
    const refreshResponsePromise = studentPage.waitForResponse((response) =>
      response.url().includes('/api/v1/auth/refresh') && response.request().method() === 'POST',
    );
    await studentPage.reload();
    expect((await refreshResponsePromise).status()).toBe(200);
    await expect(studentPage.getByText(title, { exact: true })).toBeVisible();

    // The public header Sign out action must revoke the refresh session and
    // restore the public Log In / Get Started actions after logout.
    await navigateSpa(studentPage, '/courses');
    await expect(studentPage.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    const logoutResponsePromise = studentPage.waitForResponse((response) =>
      response.url().includes('/api/v1/auth/logout') && response.request().method() === 'POST',
    );
    await studentPage.getByRole('button', { name: 'Sign out', exact: true }).click();
    const logoutResponse = await logoutResponsePromise;
    expect(logoutResponse.status()).toBe(204);
    await expect(studentPage.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
    await expect(studentPage.getByRole('link', { name: 'Log In', exact: true })).toBeVisible();
    await expect(studentPage.getByRole('link', { name: /Get Started/ })).toBeVisible();
    await navigateSpa(studentPage, '/student/dashboard');
    await expect(studentPage).toHaveURL(/\/login$/);
  } finally {
    await instructor?.context.close();
    await admin?.context.close();
    await student?.context.close();
  }
});
