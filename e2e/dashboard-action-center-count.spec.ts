import {expect, test} from './fixtures/test';

test.describe('Dashboard - review banner count', () => {
  test('the UNCATEGORIZED action item displays the real transaction count, not a dollar sum', async ({
    page,
  }) => {
    await page.goto('/transactions?type=EXPENSE&categoryName=null');
    const resultLine = page.getByTestId('result-line');
    await expect(resultLine).toContainText('transactions match');
    const count = (await resultLine.innerText()).split(' ')[0];

    await page.goto('/dashboard');

    const banner = page.getByRole('region', { name: 'Needs your review' });
    await expect(
      banner.getByRole('button', { name: `${count} uncategorized expenses` }),
    ).toBeVisible();
  });
});
