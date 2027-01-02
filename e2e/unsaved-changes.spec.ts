import {expect, Page, test} from '@playwright/test';

const question = (page: Page) => page.getByRole('alertdialog', {name: 'Discard changes?'});
const link = (page: Page, name: string) =>
  page.getByRole('navigation', {name: 'Main Navigation'}).first().getByRole('link', {name, exact: true});

async function startAccount(page: Page): Promise<void> {
  await page.getByRole('button', {name: 'Add account'}).first().click();
  await page.getByRole('complementary').locator('#name').fill('Not saved');
}

test.describe('Unsaved changes', () => {
  test('leaving a page asks, keeps the edits and address, and leaves on Discard', async ({page}) => {
    await page.goto('/budgets');
    await link(page, 'Accounts').click();
    await expect(page).toHaveURL(/\/accounts$/);
    await startAccount(page);

    await link(page, 'Categories').click();
    await question(page).getByRole('button', {name: 'Keep editing'}).click();
    await expect(question(page)).toBeHidden();
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.locator('#name')).toHaveValue('Not saved');

    await page.evaluate(() => history.back());
    await question(page).getByRole('button', {name: 'Keep editing'}).click();
    await expect(question(page)).toBeHidden();
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.locator('#name')).toHaveValue('Not saved');

    await link(page, 'Categories').click();
    await question(page).getByRole('button', {name: 'Discard'}).click();
    await expect(page).toHaveURL(/\/categories$/);
  });

  test('reloading with unsaved edits shows the browser warning', async ({page}) => {
    await page.goto('/accounts');
    await startAccount(page);
    const warning = page.waitForEvent('dialog');

    const reload = page.evaluate(() => location.reload()).catch(() => undefined);
    const dialog = await warning;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
    await reload;

    await expect(page.locator('#name')).toHaveValue('Not saved');
  });
});
