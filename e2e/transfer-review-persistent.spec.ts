import {expect, test} from './fixtures/test';
import {createTestAccount, createTestTransaction, localDay, noonUtc} from './helpers/api';

test.describe('Transfer review - persistent entry point', () => {
  test('navigating with ?action=review-transfers opens the transfer dialog, matching the Dashboard action item', async ({
    page,
  }) => {
    await page.goto('/transactions?action=review-transfers');

    await expect(page.getByRole('dialog', { name: 'Internal Transfer Reconciliation' })).toBeVisible();
  });

  test('a possible transfer shows a review pill on the Transactions page that opens the dialog', async ({
    page,
  }) => {
    const out = await createTestAccount(page, 'E2E Transfer Out');
    const into = await createTestAccount(page, 'E2E Transfer In');
    const today = noonUtc(localDay());
    await createTestTransaction(page, out.id, undefined, 'E2E Transfer out', {
      amount: 111.11,
      type: 'EXPENSE',
      transactionDate: today,
    });
    await createTestTransaction(page, into.id, undefined, 'E2E Transfer in', {
      amount: 111.11,
      type: 'INCOME',
      transactionDate: today,
    });

    await page.goto('/transactions');

    const reviewPill = page.getByRole('button', { name: /possible transfers, review$/ });
    await expect(reviewPill).toBeVisible();

    await reviewPill.click();
    await expect(page.getByRole('dialog', { name: 'Internal Transfer Reconciliation' })).toBeVisible();
  });
});
