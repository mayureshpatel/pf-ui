import { expect, test } from '@playwright/test';

const REFRESH = '**/auth/refresh';

test.describe('Startup (PF-1052)', () => {
  test('shows a loading frame until the session check answers, then the page', async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(REFRESH, async (route) => {
      await held;
      await route.continue();
    });

    await page.goto('/accounts');

    const frame = page.locator('#startup-frame');
    await expect(frame.getByText('Personal Finance')).toBeVisible();
    await expect(frame.getByRole('status')).toHaveText('Loading…');

    release();

    await expect(page.getByRole('heading', { name: 'Accounts', level: 1 })).toBeVisible();
    await expect(frame).toHaveCount(0);
  });

  for (const outage of ['no connection', '503'] as const) {
    test(`names an outage (${outage}) and Retry opens the requested page`, async ({ page }) => {
      await page.route(REFRESH, (route) =>
        outage === '503' ? route.fulfill({ status: 503, body: '' }) : route.abort(),
      );

      await page.goto('/reports?view=networth');

      const outageHeading = page.getByRole('heading', { name: "Can't reach the server" });
      await expect(outageHeading).toBeVisible();
      await expect(page.locator('#username')).toHaveCount(0);
      await expect(page).toHaveURL(/\/reports\?view=networth$/);

      await page.getByRole('button', { name: 'Retry' }).click();
      await expect(page.getByRole('button', { name: /Retry$/ })).toBeEnabled();
      await expect(outageHeading).toBeVisible();

      await page.unroute(REFRESH);
      await page.getByRole('button', { name: 'Retry' }).click();

      await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
      await expect(page).toHaveURL(/\/reports\?.*view=networth/);
      await expect(outageHeading).toHaveCount(0);
    });
  }

  test.describe('signed out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    async function signIn(page: import('@playwright/test').Page): Promise<void> {
      await page.locator('#username').fill(process.env['E2E_USERNAME']!);
      await page.locator('#password').fill(process.env['E2E_PASSWORD']!);
      await page.getByRole('button', { name: 'Sign In' }).click();
    }

    test('a link opens its page after sign-in, query included', async ({ page }) => {
      await page.goto('/reports?view=networth');
      await expect(page).toHaveURL(/\/login\?returnUrl=/);

      await signIn(page);

      await expect(page).toHaveURL(/\/reports\?.*view=networth/);
    });

    test('a return address outside the app is ignored', async ({ page }) => {
      await page.goto('/login?returnUrl=https:%2F%2Fexample.com%2F');

      await signIn(page);

      await expect(page).toHaveURL(/localhost:4200\/dashboard$/);
    });
  });
});
