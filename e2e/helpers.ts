import { expect, type Page } from '@playwright/test';

/**
 * The browser suite runs against a seeded development stack:
 *
 *   npm run db:seed
 *
 * Students now join by picking their institute, so no student code is needed.
 * Set E2E_PLACENET_ADMIN_PASSWORD if your .env uses a different first-run
 * administrator password. It creates its own student each run, so it is safe
 * to repeat.
 */
export const ADMIN = {
  username: process.env.E2E_ADMIN_USERNAME ?? 'placenet',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'Placenet2026',
};

export const PLACENET_ADMIN = {
  email: process.env.E2E_PLACENET_ADMIN_EMAIL ?? 'placenet.admin@gmail.com',
  password: process.env.E2E_PLACENET_ADMIN_PASSWORD ?? 'PlacenetAdmin2026',
};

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

export async function loginAsPlacenetAdmin(page: Page): Promise<void> {
  await page.goto('/admin/login');
  await page.fill('#identifier', PLACENET_ADMIN.email);
  await page.fill('#password', PLACENET_ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Types into a searchable picker and clicks the matching option. */
export async function pickFromPicker(page: Page, inputId: string, query: string, optionName: string): Promise<void> {
  await page.fill(`#${inputId}`, query);
  const escaped = optionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const option = page.getByRole('option', { name: new RegExp(escaped) });
  await expect(option.first()).toBeVisible();
  await option.first().click();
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
