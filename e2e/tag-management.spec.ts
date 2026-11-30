import {expect, test} from './fixtures/test';
import {deleteTestTagsContaining} from './helpers/api';

test.describe('Tag Management', () => {
  let stamp = '';

  test.afterEach(async ({page}) => {
    if (stamp) await deleteTestTagsContaining(page, stamp);
  });

  test('add, rename, view and delete a tag from the Settings page', async ({page}) => {
    stamp = String(Date.now());
    const tagName = `E2E Tag ${stamp}`;
    const renamedTagName = `${tagName} Renamed`;

    await page.goto('/settings?section=tags');
    const panel = page.getByRole('complementary');

    await page.getByRole('button', {name: 'Add tag'}).first().click();
    await panel.locator('#tag-name').fill(tagName);
    await panel.getByRole('button', {name: 'Save tag'}).click();
    await expect(page.getByText('Tag added')).toBeVisible();
    const row = page.locator('[data-tag-row]', {hasText: tagName});
    await expect(row).toBeVisible();
    await expect(row).toContainText('#3b82f6');

    await expect(panel.locator('#tag-name')).toHaveValue(tagName);
    await panel.locator('#tag-name').fill(renamedTagName);
    await panel.getByRole('button', {name: 'Save changes'}).click();
    await expect(page.getByText('Tag saved')).toBeVisible();
    const renamedRow = page.locator('[data-tag-row]', {hasText: renamedTagName});
    await expect(renamedRow).toBeVisible();

    await panel.getByRole('button', {name: 'View transactions'}).click();
    await expect(page).toHaveURL(/\/transactions\?.*tagId=/);
    await page.goBack();

    await page.locator('[data-tag-row]', {hasText: renamedTagName}).click();
    await panel.getByRole('button', {name: 'Delete tag'}).click();
    const confirmDialog = page.getByRole('alertdialog');
    await expect(confirmDialog.getByText('also removed from any transactions that carry it')).toBeVisible();
    await confirmDialog.getByRole('button', {name: 'Delete', exact: true}).click();

    await expect(page.getByText('Tag deleted')).toBeVisible();
    await expect(page.locator('[data-tag-row]', {hasText: renamedTagName})).toHaveCount(0);
  });
});
