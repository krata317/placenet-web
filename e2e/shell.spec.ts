import { test, expect } from '@playwright/test';
import { ADMIN, login, loginAsAdmin } from './helpers';

test('a correct password on the wrong tab names the right tab', async ({ page }) => {
  await login(page, 'Student', ADMIN.username, ADMIN.password);

  await expect(page.getByText(/institute administrator account/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('the sidebar column spans the whole document on a long page', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/institute/settings');

  const documentHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const columnHeight = await page
    .locator('aside')
    .evaluate((element) => element.parentElement?.getBoundingClientRect().height ?? 0);

  expect(columnHeight).toBeGreaterThanOrEqual(documentHeight - 2);
});
