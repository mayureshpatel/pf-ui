import {expect, test} from './fixtures/test';
import {
  createTestAccount,
  createTestAccountsBulk,
  createTestCategory,
  createTestMerchant,
  createTestTransaction,
  createTestTransactionsBulk,
  registerTestUser
} from './helpers/api';

test.describe('Reports explorer', () => {
  test.use({storageState: {cookies: [], origins: []}});

  const row = (page: import('@playwright/test').Page, name: string | RegExp) =>
    page.locator('[data-row]', {hasText: name});

  test('drill from a category to its transactions, compare, share and tags', async ({page}) => {
    await registerTestUser(page);
    const account = await createTestAccount(page, 'E2E Reports Account');
    const parent = await createTestCategory(page, 'E2E Reports Parent');
    const category = await createTestCategory(page, 'E2E Reports Category', parent.id);
    const merchant = await createTestMerchant(page, 'E2E Reports Merchant');
    const today = new Date().toISOString();
    await createTestTransaction(page, account.id, category.id, 'E2E Reports Purchase', {
      amount: 100, type: 'EXPENSE', transactionDate: today, merchantId: merchant.id
    });
    await createTestTransaction(page, account.id, category.id, 'E2E Reports Purchase', {
      amount: 50, type: 'EXPENSE', transactionDate: today, merchantId: merchant.id
    });
    await createTestTransaction(page, account.id, category.id, 'E2E Reports Income', {
      amount: 500, type: 'INCOME', transactionDate: today
    });

    await page.goto('/reports');

    await expect(page.getByRole('heading', {name: 'Spending by category'})).toBeVisible();
    await expect(row(page, parent.name)).toContainText('$150.00');

    await row(page, parent.name).getByRole('button', {name: new RegExp(parent.name)}).first().click();
    await expect(page.getByRole('heading', {name: `Spending by subcategory: ${parent.name}`})).toBeVisible();
    await expect(page.getByRole('navigation', {name: 'Drill path'})).toContainText(parent.name);
    await expect(row(page, category.name)).toContainText('$150.00');

    await row(page, category.name).getByRole('button', {name: new RegExp(category.name)}).first().click();
    await expect(page.getByRole('heading', {name: /Spending by merchant/})).toBeVisible();
    const merchantRow = row(page, merchant.name);
    await expect(merchantRow).toContainText('$150.00');
    await merchantRow.getByRole('button', {name: merchant.name}).first().click();
    await expect(page.getByRole('heading', {name: /^Transactions:/})).toBeVisible();
    const transactions = page.locator('app-transaction-list tbody tr');
    await expect(transactions).toHaveCount(2);
    await expect(transactions.filter({hasText: '$100.00'})).toHaveCount(1);
    await expect(transactions.filter({hasText: '$50.00'})).toHaveCount(1);

    const link = page.url();
    expect(link).toContain('drill=');
    await page.goto(link);
    await expect(page.getByRole('heading', {name: /^Transactions:/})).toBeVisible();
    await expect(page.locator('app-transaction-list tbody tr')).toHaveCount(2);

    await page.getByRole('button', {name: 'Open in Transactions'}).click();
    await expect(page).toHaveURL(/\/transactions\?.*categoryName=/);
    await expect(page).toHaveURL(/merchant=/);
    await page.goBack();

    await page.getByRole('navigation', {name: 'Drill path'}).getByRole('button', {name: 'All spending'}).click();
    await expect(page.getByRole('heading', {name: 'Spending by category'})).toBeVisible();

    await page.locator('#explore-compare').click();
    await page.getByRole('option', {name: 'Previous period'}).click();
    await expect(page.getByText(/compared with previous period/)).toBeVisible();
    await expect(row(page, parent.name)).toContainText('new');

    await page.locator('#explore-group-by').click();
    await page.getByRole('option', {name: 'Tag', exact: true}).click();
    await expect(page.getByRole('table', {name: 'Spending by tag'}).getByRole('button', {name: 'No tag', exact: true})).toBeVisible();
    await expect(page.getByText(/appears under each of its tags/)).toHaveCount(0);

  });

  test('totals cover every transaction, not just the newest 1,000', async ({page}) => {
    test.setTimeout(600_000);

    await registerTestUser(page);
    const accounts = await createTestAccountsBulk(page, 'PF-886 Cap Test Account', 20);
    const parent = await createTestCategory(page, 'PF-886 Cap Test Parent');
    const category = await createTestCategory(page, 'PF-886 Cap Test Category', parent.id);
    const merchant = await createTestMerchant(page, 'PF-886 Cap Test Vendor');
    const count = 1200;
    await createTestTransactionsBulk(
      page, accounts.map((a) => a.id), category.id, 'PF-886 Cap Test Purchase', count, 10, merchant.id
    );

    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - (count - 1));
    const iso = (d: Date): string => d.toISOString().split('T')[0];
    const range = `startDate=${iso(start)}&endDate=${iso(end)}&range=Custom`;

    await page.goto(`/reports?measure=SPENDING&groupBy=CATEGORY&${range}`);
    await expect(row(page, parent.name)).toContainText('$12,000.00');

    await page.goto(`/reports?measure=SPENDING&groupBy=MERCHANT&${range}`);
    const merchantRow = row(page, merchant.name);
    await expect(merchantRow).toContainText('$12,000.00');
    await expect(merchantRow).toContainText('1200');
  });
});
