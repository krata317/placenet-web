import { test, expect } from '@playwright/test';
import { loginAsAdmin, loginAsPlacenetAdmin, signOut } from './helpers';

test.describe.configure({ mode: 'serial' });

/**
 * Cross-cutting checks: public navigation, the platform administrator's
 * portal, the institute's own settings, and a dialog that must be centred.
 */
test.describe('public navigation', () => {
  test('the "For students" link goes to the student sign-up', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'For students' })).toHaveAttribute('href', '/register/student');
  });
});

test.describe('platform administrator', () => {
  test('signs in at the admin page and sees the platform', async ({ page }) => {
    await loginAsPlacenetAdmin(page);

    await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
    await expect(page.getByText('Institutes', { exact: true }).first()).toBeVisible();

    await page.goto('/admin/institutes');
    await expect(page.getByRole('heading', { name: 'Institutes' })).toBeVisible();
    // The seeded institute is listed with its AISHE code and student count.
    await expect(page.getByRole('cell', { name: 'Zoological Survey of India' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'C-6560' })).toBeVisible();

    await page.goto('/admin/recruiters');
    await expect(page.getByRole('heading', { name: 'Recruiters' })).toBeVisible();

    await page.goto('/admin/requests');
    await expect(page.getByRole('heading', { name: 'Registration requests' })).toBeVisible();
  });

  test('is not reachable from the student sign-in', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('institute settings', () => {
  test('shows the scoring system the institute chose', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/institute/settings');
    await expect(page.getByText(/Course scores are recorded as/)).toBeVisible();
    await signOut(page);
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
