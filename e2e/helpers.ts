import { expect, type Page } from '@playwright/test';

/**
 * The browser suite runs against a seeded development stack:
 *
 *   npm run db:seed
 *   E2E_STUDENT_CODE=<code printed by the seed> npm run test:e2e
 *
 * It creates its own student each run, so it is safe to repeat.
 */
export const ADMIN = {
  username: process.env.E2E_ADMIN_USERNAME ?? 'placenet',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'Placenet2026',
};

export const STUDENT_CODE = process.env.E2E_STUDENT_CODE ?? '';
export const STUDENT_PASSWORD = 'E2ePassword2026';

export const uniqueEmail = (): string => `e2e-${Date.now()}-${Math.floor(Math.random() * 1000)}@example.test`;
export const uniqueRoll = (): string => `E2E/${Date.now()}`;

export async function login(
  page: Page,
  role: 'Student' | 'Recruiter' | 'Institute',
  identifier: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await page.getByRole('tab', { name: role }).click();
  await page.fill('#identifier', identifier);
  await page.fill('#password', password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function loginAsAdmin(page: Page): Promise<void> {
  await login(page, 'Institute', ADMIN.username, ADMIN.password);
  await expect(page).toHaveURL(/\/institute$/);
}

/**
 * Ends the session the way a person would. Clearing cookies alone can leave the
 * app's cached identity in place for a moment, so the real sign-out is used
 * whenever the shell is on screen.
 */
export async function signOut(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Sign out' });
  if ((await button.count()) > 0) {
    await button.first().click();
    await expect(page).toHaveURL(/\/login/);
  }
  await page.context().clearCookies();
}
