import {expect, test} from './fixtures/test';
import {createTestAccount, createTestCategory, createTestTag, createTestTransaction} from './helpers/api';

test.describe('Transaction Tags', () => {
  test('assigning a tag in the edit drawer shows it as a pill and filters the ledger (PF-308)', async ({page}) => {
    await page.goto('/transactions');
    const account = await createTestAccount(page, 'E2E Tag Account');
    const parentCategory = await createTestCategory(page, 'E2E Parent Category');
    const category = await createTestCategory(page, 'E2E Category', parentCategory.id);
    const tag = await createTestTag(page, 'E2E Travel');
    const taggedTxn = await createTestTransaction(page, account.id, category.id, 'E2E Tagged Txn');
    const otherTxn = await createTestTransaction(page, account.id, category.id, 'E2E Untagged Txn');

    await page.reload();
    await page.getByRole('button', {name: 'All time'}).click();
    await page.getByRole('searchbox').fill('E2E Tagged Txn');
    const row = page.getByRole('row', {name: new RegExp(taggedTxn.description)});
    await row.getByTestId('open-transaction').click();

    const drawer = page.getByRole('complementary');
    await expect(drawer.getByRole('heading', {name: 'Edit transaction'})).toBeVisible();

    await drawer.getByText('Add tags...').click();
    await page.getByRole('option', {name: tag.name, exact: true}).click();

    await drawer.getByRole('heading', {name: 'Edit transaction'}).click();
    await drawer.getByRole('button', {name: 'Save changes'}).click();

    await expect(page.getByText('Transaction updated')).toBeVisible();
    await drawer.getByRole('button', {name: 'Close'}).click();
    await expect(drawer).toBeHidden();
    await expect(row.getByText(tag.name, {exact: true})).toBeVisible();

    await page.getByRole('searchbox').fill('');

    await page.getByTestId('filters-button').click();
    await page.getByText('Any tag').click();
    await page.getByRole('option', {name: tag.name, exact: true}).click();
    await page.getByRole('button', {name: 'Apply filters'}).click();
    await expect(page.getByTestId('filter-chip').filter({hasText: `Tag: ${tag.name}`})).toBeVisible();

    await expect(page.getByText(taggedTxn.description).first()).toBeVisible();
    await expect(page.getByText(otherTxn.description)).not.toBeVisible();
  });
});
