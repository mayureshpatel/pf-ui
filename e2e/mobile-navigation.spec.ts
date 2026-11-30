import {expect, test} from '@playwright/test';

test.describe('Mobile navigation drawer (PF-285)', () => {
  test('the hamburger button opens a genuinely visible, usable nav drawer below lg width', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.locator('header button:has(.pi-bars)').click();

    const transactionsLink = page.locator('.p-drawer').getByRole('link', {name: 'Transactions'});
    await expect(transactionsLink).toBeVisible();

    await transactionsLink.click();
    await expect(page).toHaveURL(/\/transactions(\?.*)?$/);
  });

  test('desktop navigation is unaffected: the sidebar is visible and the hamburger is hidden', async ({page}) => {
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(page.locator('header button:has(.pi-bars)')).toBeHidden();
    await expect(page.getByRole('navigation', {name: 'Main Navigation'}).first()).toBeVisible();
  });
});
