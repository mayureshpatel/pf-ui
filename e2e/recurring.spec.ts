import {expect, test} from './fixtures/test';
import {
  createTestAccount,
  createTestMerchant,
  createTestTransactionExact,
  deleteTestMerchant
} from './helpers/api';
import {trackByName} from './helpers/cleanup';

test.describe('Recurring', () => {
  test('add an item by hand, pause and resume it, then delete it', async ({page}) => {
    await page.goto('/recurring');
    const account = await createTestAccount(page, 'E2E Recurring Account');
    const merchant = await createTestMerchant(page, 'E2E Recurring Merchant');

    try {
      await page.reload();
      const panel = page.getByRole('complementary');
      await expect(panel).toHaveAccessibleName('Overview');

      await page.getByRole('button', {name: 'Add recurring'}).first().click();
      await expect(panel).toHaveAccessibleName('Add recurring');
      await panel.getByText('Choose a merchant').click();
      await page.locator('.p-select-filter').fill(merchant.name);
      await page.getByRole('option', {name: merchant.name}).click();
      await panel.getByText('Choose an account').click();
      await page.getByRole('option', {name: account.name}).click();
      await panel.getByRole('combobox', {name: 'Frequency'}).click();
      await page.getByRole('option', {name: 'Weekly', exact: true}).click();
      await panel.getByRole('spinbutton').fill('55');
      await panel.locator('#recurring-next-date').click();
      await page.getByRole('button', {name: 'Next Month'}).click();
      await page.locator('td.p-datepicker-day-cell:not(.p-datepicker-other-month)').getByText('1', {exact: true}).click();
      await panel.getByRole('button', {name: 'Add recurring'}).click();

      await expect(page.getByText('Recurring item added')).toBeVisible();
      await expect(panel).toHaveAccessibleName(merchant.name);
      const row = page.getByTestId('open-item').filter({hasText: merchant.name});
      await expect(row).toContainText('$55.00');
      await expect(page.getByTestId('group-header').filter({hasText: 'Weekly'})).toBeVisible();

      await panel.getByRole('button', {name: 'Pause'}).click();
      await expect(page.getByText('Paused', {exact: true}).first()).toBeVisible();
      await expect(row).toContainText('Paused');
      await panel.getByRole('button', {name: 'Resume'}).click();
      await expect(page.getByText('Resumed')).toBeVisible();
      await expect(row).not.toContainText('Paused');

      await panel.getByRole('button', {name: 'Delete'}).click();
      await page.getByRole('alertdialog').getByRole('button', {name: 'Delete', exact: true}).click();
      await expect(page.getByText('Recurring item deleted')).toBeVisible();
      await expect(page.getByTestId('open-item').filter({hasText: merchant.name})).toHaveCount(0);
      await expect(panel).toHaveAccessibleName('Overview');
    } finally {
      await deleteTestMerchant(page, merchant.id);
    }
  });

  test('review a detected pattern, add it, then remove the item and its merchant', async ({page}) => {
    await page.goto('/recurring');
    const account = await createTestAccount(page, 'E2E Pattern Account');
    const patternName = `E2E PATTERN ${Date.now()}`;
    const now = new Date();
    for (let monthsAgo = 3; monthsAgo >= 1; monthsAgo--) {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 15)).toISOString();
      await createTestTransactionExact(page, account.id, patternName, {amount: 75, transactionDate: date});
    }

    await page.reload();
    const panel = page.getByRole('complementary');
    await expect(page.getByTestId('patterns-strip')).toBeVisible();
    await page.getByTestId('patterns-strip').getByRole('button', {name: 'Review'}).click();
    await expect(panel).toHaveAccessibleName('Patterns found');

    await panel.getByTestId('pattern-row').filter({hasText: patternName}).click();
    await expect(panel).toHaveAccessibleName(patternName);
    const merchantName = `E2E Pattern Merchant ${Date.now()}`;
    await panel.getByLabel('New merchant name').fill(merchantName);
    await panel.getByRole('button', {name: 'Add to recurring'}).click();

    await expect(page.getByText('Added to recurring')).toBeVisible();
    await trackByName(page, 'merchant', merchantName);
    const row = page.getByTestId('open-item').filter({hasText: merchantName});
    await expect(row).toContainText('$75.00');
    await expect(page.getByTestId('group-header').filter({hasText: 'Monthly'})).toBeVisible();

    await row.click();
    await panel.getByRole('button', {name: 'Delete'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.getByText('Recurring item deleted')).toBeVisible();

    await page.goto('/merchants');
    await page.getByLabel('Search merchants').fill(merchantName);
    await page.getByTestId('open-merchant').filter({hasText: merchantName}).click();
    await page.getByRole('complementary').getByRole('button', {name: 'Delete merchant'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.getByText('Merchant deleted')).toBeVisible();
  });
});
