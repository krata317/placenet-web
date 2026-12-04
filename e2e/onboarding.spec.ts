import { test, expect } from '@playwright/test';
import {
  ADMIN,
  STUDENT_CODE,
  STUDENT_PASSWORD,
  login,
  loginAsAdmin,
  signOut,
  uniqueEmail,
  uniqueRoll,
} from './helpers';

test.describe.configure({ mode: 'serial' });

/**
 * The whole life of a student, through the browser: request, approval, sign-in,
 * removal, the notice they see, and the restore. It is one scenario on purpose —
 * each step depends on the previous one.
 */
test.describe('student onboarding and removal', () => {
  test.skip(!STUDENT_CODE, 'Set E2E_STUDENT_CODE from `npm run db:seed` to run this suite.');

  const email = uniqueEmail();
  const roll = uniqueRoll();

  test('a student files a request and sees the waiting screen', async ({ page }) => {
    await page.goto('/register/student');
    await page.selectOption('#instituteId', { index: 1 });
    await page.fill('#studentCode', STUDENT_CODE);
    await page.fill('#fullName', 'E2E Student');
    await page.selectOption('#gender', 'FEMALE');
    await page.fill('#rollNumber', roll);
    await page.fill('#email', email);
    await page.fill('#resumeUrl', 'https://example.com/e2e-resume.pdf');
    await page.fill('#password', STUDENT_PASSWORD);
    await page.fill('#confirmPassword', STUDENT_PASSWORD);
    await page.getByRole('button', { name: /send request/i }).click();

    await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('the institute approves it and the student can sign in', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/onboarding');

    const row = page.getByRole('row', { name: new RegExp(email) });
    await row.getByRole('button', { name: /^Approve$/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Approve$/i }).click();
    await expect(page.getByText(/Waiting for you · 0/)).toBeVisible();

    await signOut(page);
    await login(page, 'Student', email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/student$/);
  });

  test('the institute schedules a removal and the student sees the notice', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/students');
    await page.getByPlaceholder(/search by name or email/i).fill(roll);
    await page.getByRole('button', { name: /^Search$/i }).click();
    await page.getByRole('link', { name: /^Open$/i }).first().click();

    await page.getByRole('button', { name: /^Remove student$/i }).first().click();
    await page.getByLabel(/your password/i).fill(ADMIN.password);
    await page.getByLabel(/type delete to confirm/i).fill('DELETE');
    await page.getByRole('button', { name: /^Remove student$/i }).last().click();

    await expect(page.getByRole('heading', { name: 'Scheduled for removal' })).toBeVisible();

    await signOut(page);
    await login(page, 'Student', email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/account-scheduled$/);
    await expect(page.getByText(/placement team scheduled this/i)).toBeVisible();
  });

  test('the institute restores the student', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/students');
    await page.getByPlaceholder(/search by name or email/i).fill(roll);
    await page.getByRole('button', { name: /^Search$/i }).click();
    await page.getByRole('link', { name: /^Open$/i }).first().click();

    await page.getByRole('button', { name: /keep this student/i }).click();
    await expect(page.getByRole('heading', { name: 'E2E Student' })).toBeVisible();
    await expect(page.getByText(/scheduled for removal/i)).toHaveCount(0);
  });
});
