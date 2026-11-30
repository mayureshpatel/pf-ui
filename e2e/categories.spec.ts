import {expect, test} from './fixtures/test';
import {deleteTestCategoriesContaining, registerTestUser} from './helpers/api';

test.describe('Categories', () => {
  let stamp = 0;

  test.afterEach(async ({page}) => {
    if (stamp) await deleteTestCategoriesContaining(page, String(stamp));
  });

  test('create a parent and child, edit the child, then tick and delete both as unused', async ({page}) => {
    stamp = Date.now();
    const parentName = `E2E Category Parent ${stamp}`;
    const childName = `E2E Category Child ${stamp}`;
    const renamedChildName = `${childName} Renamed`;

    await page.goto('/categories');
    const panel = page.getByRole('complementary');
    await expect(panel).toHaveAccessibleName('Overview');

    await page.getByRole('button', {name: 'Add category'}).first().click();
    await expect(panel).toHaveAccessibleName('Add category');
    await panel.getByLabel('Name').fill(parentName);
    await panel.getByRole('button', {name: 'Add category'}).click();
    await expect(page.getByText('Category added')).toBeVisible();
    await expect(panel).toHaveAccessibleName(parentName);
    await expect(page.getByText('Category added')).toBeHidden();

    await page.getByRole('button', {name: 'Add category'}).first().click();
    await expect(panel).toHaveAccessibleName('Add category');
    await panel.getByLabel('Name').fill(childName);
    await panel.getByText('No parent').click();
    await page.getByRole('option', {name: parentName}).click();
    await panel.getByRole('button', {name: 'Add category'}).click();
    await expect(page.getByText('Category added')).toBeVisible();
    await expect(panel).toHaveAccessibleName(childName);

    await page.getByLabel('Search categories').fill(String(stamp));
    await expect(page.getByTestId('open-category').filter({hasText: parentName})).toBeVisible();
    const childRow = page.getByTestId('open-category').filter({hasText: childName});
    await expect(childRow).toBeVisible();

    await childRow.click();
    await expect(panel).toHaveAccessibleName(childName);
    await panel.getByLabel('Name').fill(renamedChildName);
    await panel.getByRole('button', {name: 'Save changes'}).click();
    await expect(page.getByText('Category updated')).toBeVisible();
    await expect(page.getByTestId('open-category').filter({hasText: renamedChildName})).toBeVisible();

    await page.getByRole('button', {name: /^Unused/}).click();
    await page.getByLabel(`Select ${renamedChildName}`).click();
    await expect(page.getByLabel(`Select ${renamedChildName}`)).toBeChecked();
    await page.getByLabel(`Select ${parentName}`).click();
    await expect(page.getByLabel(`Select ${parentName}`)).toBeChecked();
    await expect(panel).toHaveAccessibleName('2 selected');
    await panel.getByRole('button', {name: 'Delete 2 categories'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Delete', exact: true}).click();

    await expect(page.getByText('Deleted 2 categories')).toBeVisible();
    await expect(page.getByTestId('open-category').filter({hasText: String(stamp)})).toHaveCount(0);
    await expect(panel).toHaveAccessibleName('Overview');
  });

  test('add a parent with subcategories in one go, then see a repeat reported as skipped', async ({page}) => {
    stamp = Date.now();
    const parentName = `E2E Bulk Parent ${stamp}`;
    const subs = [`E2E Bulk Sub A ${stamp}`, `E2E Bulk Sub B ${stamp}`, `E2E Bulk Sub C ${stamp}`];

    await page.goto('/categories');
    const panel = page.getByRole('complementary');
    const fillAndCreate = async () => {
      await page.getByRole('button', {name: 'Add several'}).click();
      await expect(panel).toHaveAccessibleName('Add several categories');
      await panel.getByLabel('Parent name').fill(parentName);
      await panel.getByLabel('Subcategories').fill(subs.join('\n'));
      await panel.getByRole('button', {name: 'Create', exact: true}).click();
    };

    await fillAndCreate();
    await expect(page.getByText('Created 4 categories (1 parent, 3 subcategories)')).toBeVisible();
    await expect(panel).toHaveAccessibleName('Overview');

    await page.getByLabel('Search categories').fill(String(stamp));
    await expect(page.getByTestId('open-category').filter({hasText: parentName})).toBeVisible();
    for (const sub of subs) {
      await expect(page.getByTestId('open-category').filter({hasText: sub})).toBeVisible();
    }

    await fillAndCreate();
    await expect(panel.getByTestId('bulk-result')).toBeVisible();
    await expect(panel.getByRole('heading', {name: 'Skipped (4)'})).toBeVisible();
    await panel.getByTestId('bulk-done').click();
    await expect(panel).toHaveAccessibleName('Overview');
  });

  test.describe('with a fresh user', () => {
    test.use({storageState: {cookies: [], origins: []}});

    test('add a starter set to an empty account, leaving one parent unticked', async ({page}) => {
      stamp = 0;
      await registerTestUser(page);
      await page.goto('/categories');
      const panel = page.getByRole('complementary');

      await page.getByTestId('add-starter-empty').click();
      await expect(panel).toHaveAccessibleName('Add a starter set');
      await expect(panel.getByTestId('starter-count')).toHaveText('73 categories selected');

      await panel.getByRole('checkbox', {name: /^Taxes/}).uncheck();
      await expect(panel.getByTestId('starter-count')).toHaveText('69 categories selected');

      test.setTimeout(120_000);
      await panel.getByRole('button', {name: 'Add selected'}).click();
      await expect(page.getByText('Created 69 categories (13 parents, 56 subcategories)')).toBeVisible({
        timeout: 90_000
      });
      await expect(panel).toHaveAccessibleName('Overview');

      const rows = page.getByTestId('open-category');
      await expect(rows.getByText('Housing', {exact: true})).toHaveCount(1);
      await expect(rows.getByText('Transfers', {exact: true})).toHaveCount(1);
      await expect(rows.getByText('Taxes', {exact: true})).toHaveCount(0);
      await expect(page.getByTestId('add-starter')).toHaveCount(0);
    });
  });
});
