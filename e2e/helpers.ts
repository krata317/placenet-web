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

export async function signOut(page: Page): Promise<void> {
  await page.context().clearCookies();
}
