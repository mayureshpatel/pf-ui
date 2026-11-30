import {expect, test} from './fixtures/test';
import {trackRuleByKeyword} from './helpers/cleanup';
import {createTestAccount, createTestCategory, createTestTransaction, registerTestUser} from './helpers/api';

test.describe('Settings', () => {
  test.use({storageState: {cookies: [], origins: []}});

  test('add, edit, apply and delete a category rule', async ({page}) => {
    await registerTestUser(page);

    const parentCategory = await createTestCategory(page, 'E2E Rule Parent');
    const category = await createTestCategory(page, 'E2E Rule Category', parentCategory.id);
    const account = await createTestAccount(page, 'E2E Rule Account');

    const keyword = `TESTKEYWORD${Date.now()}`;
    const transaction = await createTestTransaction(page, account.id, undefined, keyword, {amount: 42.5});

    await page.goto('/settings?section=rules');
    const panel = page.getByRole('complementary');

    await page.getByRole('button', {name: 'Add rule'}).first().click();
    await expect(panel).toHaveAccessibleName('Add rule');
    await panel.locator('#rule-keywords').fill(keyword);
    await panel.getByRole('combobox', {name: 'Category'}).click();
    await page.getByRole('option', {name: category.name}).click();
    await panel.getByRole('button', {name: 'Save rule'}).click();

    try {
      await expect(page.getByText('Rule added')).toBeVisible();
    } finally {
      await trackRuleByKeyword(page, keyword);
    }
    await expect(panel).toHaveAccessibleName('Edit rule');
    const row = page.locator('[data-rule-row]', {hasText: keyword});
    await expect(row).toContainText(category.name);
    await expect(row).not.toContainText('Priority');

    await panel.locator('#rule-priority').fill('4');
    await panel.getByRole('button', {name: 'Save changes'}).click();
    await expect(page.getByText('Rule saved')).toBeVisible();
    await expect(row).toContainText('Priority 4');

    await page.getByRole('button', {name: 'Apply rules'}).first().click();
    const applyDialog = page.getByRole('dialog');
    await expect(applyDialog.getByText('Apply Category Rules')).toBeVisible();
    await expect(applyDialog.getByRole('heading', {name: '1 transaction to update'})).toBeVisible();
    await expect(applyDialog.getByRole('cell', {name: transaction.description, exact: true})).toBeVisible();
    await expect(applyDialog.getByRole('cell', {name: 'Uncategorized', exact: true})).toBeVisible();
    await expect(applyDialog.getByText(category.name)).toBeVisible();
    await applyDialog.getByRole('button', { name: /Apply \d+ changes?$/ }).click();
    await expect(page.getByText('Rules successfully applied to transactions.')).toBeVisible();
    await expect(applyDialog).toBeHidden();

    await panel.getByRole('button', {name: 'Delete rule'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.getByText('Rule deleted')).toBeVisible();
    await expect(row).toHaveCount(0);
  });

  test('choose a theme, keep it after a reload, and deep link to a section', async ({page}) => {
    await registerTestUser(page);

    await page.goto('/settings?section=appearance');
    await expect(page.getByRole('radiogroup', {name: 'Theme'})).toBeVisible();
    await page.getByText('Dark', {exact: true}).click();
    await expect(page.locator('html')).toHaveClass(/my-app-dark/);

    await page.reload();
    await expect(page.locator('html')).toHaveClass(/my-app-dark/);
    await expect(page.getByRole('radio', {name: 'Dark'})).toBeChecked();

    await page.getByText('Light', {exact: true}).click();
    await expect(page.locator('html')).not.toHaveClass(/my-app-dark/);

    await page.getByRole('button', {name: 'Tags'}).click();
    await expect(page).toHaveURL(/section=tags/);
    await expect(page.getByRole('heading', {name: 'Tags'})).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/section=appearance/);
  });
});
