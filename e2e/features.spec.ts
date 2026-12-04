import { test, expect } from '@playwright/test';
import { ADMIN, STUDENT_CODE, STUDENT_PASSWORD, login, loginAsAdmin, signOut, uniqueEmail, uniqueRoll } from './helpers';

/**
 * Covers the behaviour added in this pass: the public "For students" link, the
 * institute code toggle, a student picking one of their institute's courses,
 * the identity shown in the shell, and a dialog that is centred in the viewport
 * rather than anchored to the button that opened it.
 */
test.describe.configure({ mode: 'serial' });

// Shared by the student flow and the admin check that follows it.
const email = uniqueEmail();
const roll = uniqueRoll();

test.describe('public navigation', () => {
  test('the "For students" link goes to the student sign-up', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'For students' })).toHaveAttribute('href', '/register/student');
  });
});

test.describe('student course and identity', () => {
  test.skip(!STUDENT_CODE, 'Set E2E_STUDENT_CODE from `npm run db:seed` to run this suite.');

  test('a student joins, picks a course, and sees their own name in the shell', async ({ page }) => {
    await page.goto('/register/student');
    await page.selectOption('#instituteId', { index: 1 });
    await page.fill('#studentCode', STUDENT_CODE);
    await page.fill('#fullName', 'Course Tester');
    await page.selectOption('#gender', 'FEMALE');
    await page.fill('#rollNumber', roll);
    await page.fill('#email', email);
    await page.fill('#resumeUrl', 'https://example.com/course-tester.pdf');
    await page.fill('#password', STUDENT_PASSWORD);
    await page.fill('#confirmPassword', STUDENT_PASSWORD);
    await page.getByRole('button', { name: /send request/i }).click();
    await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();

    await loginAsAdmin(page);
    await page.goto('/institute/onboarding');
    const row = page.getByRole('row', { name: new RegExp(email) });
    await row.getByRole('button', { name: /^Approve$/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Approve$/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await signOut(page);
    await login(page, 'Student', email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/student$/);

    // The header identifies the student, not the institute.
    await expect(page.getByRole('banner')).toContainText('Course Tester');

    await page.goto('/student/profile');
    await page.getByRole('tab', { name: 'Academics' }).click();

    const courseSelect = page.locator('#UNDERGRAD-course');
    // The catalogue is fetched when the section opens.
    await expect(courseSelect.locator('option', { hasText: 'B.Tech' }).first()).toBeAttached();
    const optionLabels = await courseSelect.locator('option').allTextContents();
    const chosen = optionLabels.find((label) => label.includes('B.Tech'));
    expect(chosen, 'the seeded institute should offer a B.Tech course').toBeTruthy();
    await courseSelect.selectOption({ label: chosen as string });
    await page.fill('#UNDERGRAD-institution', 'Northfield Institute of Technology');
    await page.fill('#UNDERGRAD-year', '2026');
    await page.fill('#UNDERGRAD-score', '82');
    await page.locator('#UNDERGRAD-course').locator('xpath=ancestor::form').getByRole('button', { name: /^Save/ }).click();
    await expect(page.getByText('Saved.')).toBeVisible();

    await page.goto('/student');
    await expect(page.getByText(chosen as string).first()).toBeVisible();
  });
});

test.describe('institute settings', () => {
  test('the code button toggles between showing and hiding', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/settings');

    await page.getByRole('button', { name: /show current code/i }).click();
    const hide = page.getByRole('button', { name: /^Hide code$/i });
    await expect(hide).toBeVisible();
    await expect(page.locator('code')).toBeVisible();

    await hide.click();
    await expect(page.getByRole('button', { name: /show current code/i })).toBeVisible();
    await expect(page.locator('code')).toHaveCount(0);
  });

  test('a dialog opens in the middle of the viewport', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/settings');
    await page.getByRole('button', { name: /schedule deletion/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (box && viewport) {
      const centreX = box.x + box.width / 2;
      const centreY = box.y + box.height / 2;
      expect(Math.abs(centreX - viewport.width / 2)).toBeLessThan(2);
      expect(Math.abs(centreY - viewport.height / 2)).toBeLessThan(2);
    }

    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  });
});

test.describe('admin view of a student', () => {
  test('the resume link and rounded table are present', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/students');
    await page.getByPlaceholder(/search by name or email/i).fill(roll);
    await page.getByRole('button', { name: /^Search$/i }).click();
    await page.getByRole('link', { name: /^Open$/i }).first().click();

    await expect(page.getByRole('link', { name: /resume/i })).toHaveAttribute('href', /course-tester\.pdf/);

    const radius = await page
      .locator('table')
      .first()
      .locator('xpath=..')
      .evaluate((element) => getComputedStyle(element).borderBottomLeftRadius);
    expect(radius).not.toBe('0px');

    // Keep the admin session clean for the next run.
    expect(ADMIN.username).toBeTruthy();
  });
});
