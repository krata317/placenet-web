import { test, expect } from '@playwright/test';
import { ADMIN, STUDENT_PASSWORD, login, loginAsAdmin, pickFromPicker, signOut, uniqueEmail, uniqueRoll } from './helpers';

test.describe.configure({ mode: 'serial' });

/**
 * The whole life of a student through the browser: join request, approval,
 * first sign-in and setup, removal, the notice, and the restore. It is one
 * scenario on purpose — each step depends on the previous one.
 */
test.describe('student onboarding and removal', () => {
  const email = uniqueEmail();
  const roll = uniqueRoll();

  test('a student files a request by picking their institute', async ({ page }) => {
    await page.goto('/register/student');
    await pickFromPicker(page, 'institute', 'Zoological', 'Zoological Survey of India');
    await page.fill('#fullName', 'E2E Student');
    await page.fill('#rollNumber', roll);
    await page.fill('#email', email);
    await page.fill('#password', STUDENT_PASSWORD);
    await page.fill('#confirmPassword', STUDENT_PASSWORD);
    await page.getByRole('button', { name: /send request/i }).click();

    await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('the institute approves it and the student completes setup', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/onboarding');

    const row = page.getByRole('row', { name: new RegExp(email) });
    await row.getByRole('button', { name: /^Approve$/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Approve$/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await signOut(page);
    await login(page, 'Student', email, STUDENT_PASSWORD);
    // Approved, but the first sign-in must finish the profile first.
    await expect(page).toHaveURL(/\/student\/setup$/);

    await page.selectOption('#gender', 'FEMALE');
    await page.fill('#resumeUrl', 'https://example.com/e2e-resume.pdf');
    await page.selectOption('#courseId', { index: 1 });

    await page.fill('#class10-board', 'CBSE');
    await page.fill('#class10-year', '2020');
    await page.fill('#class10-score', '88');
    await page.fill('#class12-board', 'CBSE');
    await page.fill('#class12-stream', 'Science (PCM)');
    await page.fill('#class12-year', '2022');
    await page.fill('#class12-score', '84');
    await page.fill('#course-score', '82');
    await page.fill('#course-year', '2026');
    await page.fill('#course-backlogs', '0');

    await page.getByRole('button', { name: /finish setup/i }).click();
    await expect(page).toHaveURL(/\/student$/);
    await expect(page.getByText('E2E Student').first()).toBeVisible();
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
