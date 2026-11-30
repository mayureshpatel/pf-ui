import {expect, test} from './fixtures/test';
import {trackEveryBudget} from './helpers/cleanup';
import {
  createTestAccount,
  createTestBudget,
  createTestCategory,
  createTestTransaction,
  registerTestUser
} from './helpers/api';

test.describe('Budgets', () => {
  test.use({storageState: {cookies: [], origins: []}});

  async function seedCategoryWithSpending(page: import('@playwright/test').Page) {
    const parentCategory = await createTestCategory(page, 'E2E Budget Parent');
    const category = await createTestCategory(page, 'E2E Budget Category', parentCategory.id);
    const account = await createTestAccount(page, 'E2E Budget Account');
    const now = new Date();
    const currentMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15)).toISOString();
    await createTestTransaction(page, account.id, category.id, 'E2E Budget Expense', {
      amount: 120, type: 'EXPENSE', transactionDate: currentMonthDate
    });
    return category;
  }

  test('set a budget, then edit its limit and remove it', async ({page}) => {
    await registerTestUser(page);
    const category = await seedCategoryWithSpending(page);

    await page.goto('/budgets');
    const panel = page.getByRole('complementary');
    await expect(panel).toHaveAccessibleName('Overview');

    await page.getByRole('button', {name: 'Add budget'}).first().click();
    await expect(panel).toHaveAccessibleName('Add budget');
    await panel.getByText('Select a category').click();
    await page.getByRole('option', {name: category.name}).click();
    await panel.getByRole('spinbutton').fill('300');
    await panel.getByRole('button', {name: 'Add budget'}).click();

    await expect(page.getByText('Budget added')).toBeVisible();
    const row = page.getByTestId('open-budget').filter({hasText: category.name});
    await expect(row).toContainText('$120.00 of $300.00');
    await expect(row).toContainText('$180.00 left');
    await expect(panel).toHaveAccessibleName(category.name);

    await panel.getByRole('button', {name: 'Close', exact: true}).click();
    await expect(panel).toHaveAccessibleName('Overview');
    await expect(panel.getByTestId('left-to-spend')).toContainText('$180.00');

    await row.click();
    await panel.getByRole('spinbutton').fill('400');
    await panel.getByRole('button', {name: 'Save limit'}).click();
    await expect(page.getByText('Budget updated')).toBeVisible();
    await expect(row).toContainText('$280.00 left');

    await panel.getByRole('button', {name: 'Remove budget'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Remove', exact: true}).click();
    await expect(page.getByText('Budget removed')).toBeVisible();
    await expect(row).toContainText('$120.00 spent');
    await expect(row).toContainText('No limit');
    await expect(panel).toHaveAccessibleName('Overview');
  });

  test('copy last month fills the gaps in this month', async ({page}) => {
    await registerTestUser(page);
    const category = await seedCategoryWithSpending(page);
    const now = new Date();
    const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    await createTestBudget(page, category.id, 250, last.getUTCMonth() + 1, last.getUTCFullYear());

    await page.goto('/budgets');
    await expect(page.getByText(/No budgets for/)).toBeVisible();

    await page.getByRole('button', {name: "Copy last month's limits"}).click();
    await expect(page.getByRole('button', {name: 'Fill gaps'})).toBeFocused();
    await page.getByRole('button', {name: 'Fill gaps'}).click();

    try {
      await expect(page.getByText('Added 1 limit')).toBeVisible();
    } finally {
      await trackEveryBudget(page);
    }
    const row = page.getByTestId('open-budget').filter({hasText: category.name});
    await expect(row).toContainText('$120.00 of $250.00');
  });
});

test.describe('Budgets month switcher', () => {
  test('changing month fires one status request and updates the URL (PF-819)', async ({page}) => {
    const statusRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/budgets/status')) statusRequests.push(req.url());
    });

    await page.goto('/budgets');
    await expect(page.getByTestId('month-label')).toBeVisible();
    await page.waitForLoadState('networkidle');
    statusRequests.length = 0;

    await page.getByRole('button', {name: 'Next month'}).click();
    await page.waitForLoadState('networkidle');

    expect(statusRequests).toHaveLength(1);
    await expect(page).toHaveURL(/month=\d+&year=\d+/);
    await expect(page.getByRole('button', {name: 'This month'})).toBeVisible();

    await page.getByRole('button', {name: 'This month'}).click();
    await expect(page.getByRole('button', {name: 'This month'})).toHaveCount(0);
  });
});
