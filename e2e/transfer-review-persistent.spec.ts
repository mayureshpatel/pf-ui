import { expect, test } from './fixtures/test';
import { createTestAccount, createTestTransaction, localDay, noonUtc } from './helpers/api';

test.describe('Transfer review - persistent entry point', () => {
  test('navigating with ?action=review-transfers opens the transfer dialog, matching the Dashboard action item', async ({
    page,
  }) => {
    await page.goto('/transactions?action=review-transfers');

    await expect(page.getByRole('dialog', { name: 'Review transfers' })).toBeVisible();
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

    const reviewPill = page.getByRole('button', { name: /^Review transfers \(\d+\)$/ });
    await expect(reviewPill).toBeVisible();

    await reviewPill.click();
    await expect(page.getByRole('dialog', { name: 'Review transfers' })).toBeVisible();
  });

  test('approving on a phone keeps the dialog open, shows both sides and can be undone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const out = await createTestAccount(page, 'E2E Phone Out');
    const into = await createTestAccount(page, 'E2E Phone In');
    const today = noonUtc(localDay());
    for (const amount of [222.21, 222.22]) {
      await createTestTransaction(page, out.id, undefined, `E2E Phone out ${amount}`, {
        amount,
        type: 'EXPENSE',
        transactionDate: today,
      });
      await createTestTransaction(page, into.id, undefined, `E2E Phone in ${amount}`, {
        amount,
        type: 'INCOME',
        transactionDate: today,
      });
    }

    await page.goto('/transactions?action=review-transfers');
    const dialog = page.getByRole('dialog', { name: 'Review transfers' });
    const mine = dialog.getByTestId('transfer-pair').filter({ hasText: 'E2E Phone out' });
    await expect(mine).toHaveCount(2);

    for (const part of [
      mine.first().getByTestId('money-out'),
      mine.first().getByTestId('money-in'),
      mine.first().getByRole('button', { name: 'Confirm Pair' }),
      mine.first().getByRole('button', { name: 'Ignore' }),
    ]) {
      await part.scrollIntoViewIfNeeded();
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    }
    const sideways = await dialog.evaluate(
      (root) =>
        [root, ...root.querySelectorAll('*')].filter(
          (e) =>
            e.scrollWidth > e.clientWidth + 1 &&
            ['auto', 'scroll'].includes(getComputedStyle(e).overflowX),
        ).length,
    );
    expect(sideways).toBe(0);

    await mine.first().getByRole('button', { name: 'Confirm Pair' }).click();
    await expect(dialog.getByTestId('approval-status')).toContainText('Approved 1 pair');
    await expect(mine).toHaveCount(1);

    await dialog.getByRole('button', { name: 'Undo' }).click();
    await expect(mine).toHaveCount(2);
    await expect(dialog).toBeVisible();
  });
});
