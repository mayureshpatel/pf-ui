import type {Page} from '@playwright/test';
import {expect, test} from './fixtures/test';
import {
  createTestAccount,
  createTestMerchantExact,
  createTestTransactionExact,
  localDay,
  noonUtc,
  uniqueWord,
  unlinkedGroup
} from './helpers/api';

const runTag = (): string => {
  const letters = (text: string): string => text.replace(/[0-9]/g, (d) => 'ABCDEFGHIJ'[Number(d)]);
  const random = Array.from({length: 4}, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
  return `K${letters(Date.now().toString(36))}${random}`.toUpperCase();
};

interface Seed {
  tag: string;
  fuelWord: string;
  kroger: {id: number; name: string};
  fuelCenter: {id: number; name: string};
}

async function seed(page: Page): Promise<Seed> {
  const tag = runTag();
  const fuelWord = uniqueWord('FUEL');
  const word = tag.charAt(0) + tag.slice(1).toLowerCase();
  const account = await createTestAccount(page, `E2E Look-alike ${tag}`);
  const today = localDay();
  for (const description of [
    `KROGER ${tag} #431`,
    `KROGER ${tag} #12`,
    `KROGER ${tag} ${fuelWord} CTR #1`,
    `KROGER ${tag} ${fuelWord} CTR #2`,
  ]) {
    await createTestTransactionExact(page, account.id, description, {
      amount: 25,
      transactionDate: noonUtc(today),
    });
  }
  const kroger = await createTestMerchantExact(page, `Kroger ${word}`);
  const fuelCenter = await createTestMerchantExact(page, `Kroger ${word} ${fuelWord.charAt(0)}${fuelWord.slice(1).toLowerCase()} Center`);
  return {tag, fuelWord, kroger, fuelCenter};
}

test.describe('Merchants look-alike guard', () => {
  test('the picker flags the fuel descriptions, leaves them out, and undoes the link', async ({page}) => {
    const {tag, fuelWord, kroger, fuelCenter} = await seed(page);

    await page.goto('/merchants');
    const panel = page.getByRole('complementary');
    await page.getByLabel('Search merchants').fill(kroger.name);
    await page.getByTestId('open-merchant').filter({has: page.getByTitle(kroger.name, {exact: true})}).click();
    await expect(panel).toHaveAccessibleName(kroger.name);
    await panel.getByRole('button', {name: 'Link descriptions'}).click();
    await expect(panel).toHaveAccessibleName('Link descriptions');

    const search = panel.getByLabel('Search descriptions');
    const groups = panel.getByTestId('picker-group');
    await search.fill(`${tag} -${fuelWord.toLowerCase()}`);
    await expect(groups).toHaveCount(1);
    await expect(groups.getByTestId('select-group')).toHaveAccessibleName(`Select group KROGER ${tag}`);
    await search.fill(tag);
    await expect(groups).toHaveCount(2);

    const groupNamed = (name: string) =>
      groups.filter({has: page.getByRole('checkbox', {name: `Select group ${name}`, exact: true})});
    const store = groupNamed(`KROGER ${tag}`);
    const fuel = groupNamed(`KROGER ${tag} ${fuelWord} CTR`);
    await store.getByTestId('select-group').check();
    await fuel.getByTestId('select-group').check();
    await expect(panel.getByTestId('description-row').getByRole('checkbox', {checked: true})).toHaveCount(4);

    await panel.getByRole('button', {name: 'Link 4 descriptions'}).click();
    const guard = panel.getByTestId('link-guard');
    await expect(guard).toContainText(`2 of these contain ${fuelWord}`);
    await expect(guard).toContainText(`which ${kroger.name} doesn't.`);
    await expect(guard).toContainText(fuelCenter.name);
    await expect(guard.getByRole('button', {name: 'Leave those out, link 2'})).toBeFocused();

    await guard.getByRole('button', {name: 'Leave those out, link 2'}).click();
    await expect(panel).toHaveAccessibleName(kroger.name);
    const status = panel.getByTestId('link-result-announcement');
    await expect(status).toHaveText(`Linked 2 to ${kroger.name} · 2 transactions filled`);
    await expect(panel.getByTestId('linked-description')).toHaveCount(2);
    await expect(panel.getByTestId('linked-description').filter({hasText: fuelWord})).toHaveCount(0);

    await panel.getByTestId('link-result-undo').click();
    await expect(status).toHaveText('Link undone');
    await expect(panel.getByText('No descriptions linked yet.')).toBeVisible();
  });

  test('the Unlinked tab warns only for the look-alike group, then links it to the right merchant', async ({page}) => {
    const {tag, fuelWord, kroger, fuelCenter} = await seed(page);

    await page.goto('/merchants?view=unlinked');
    await page.getByLabel('Search unlinked descriptions').fill(tag);
    const rows = page.getByTestId('group-row');
    await expect(rows).toHaveCount(2);
    const store = unlinkedGroup(page, `KROGER ${tag}`);
    const fuel = unlinkedGroup(page, `KROGER ${tag} ${fuelWord} CTR`);
    const choose = async (row: typeof store, merchantName: string): Promise<void> => {
      const searched = page.waitForResponse(
        (r) => r.request().method() === 'GET' && new URL(r.url()).searchParams.get('search') === merchantName,
      );
      await row.getByRole('combobox').fill(merchantName);
      await searched;
      await row.getByRole('option', {name: merchantName, exact: true}).click();
    };

    await choose(fuel, kroger.name);
    const guard = fuel.getByTestId('link-guard');
    await expect(guard).toContainText(`All 2 of these contain ${fuelWord}`);
    await expect(guard).toContainText(fuelCenter.name);
    await guard.getByRole('button', {name: "Don't link these"}).click();
    await expect(guard).toHaveCount(0);
    await expect(rows).toHaveCount(2);

    const status = page.locator('app-unlinked-groups').getByTestId('link-result-announcement');
    await choose(store, kroger.name);
    await expect(status).toHaveText(`Linked 2 to ${kroger.name} · 2 transactions filled`);
    await expect(page.getByTestId('link-guard')).toHaveCount(0);
    await expect(rows).toHaveCount(1);

    await fuel.getByRole('button', {name: /^Show descriptions for/}).click();
    const fuelBoxes = fuel.getByTestId('variant-row').getByRole('checkbox');
    await expect(fuelBoxes).toHaveCount(2);
    for (const box of await fuelBoxes.all()) await box.check();
    await choose(fuel, fuelCenter.name);
    await expect(status).toHaveText(`Linked 2 to ${fuelCenter.name} · 2 transactions filled`);
    await expect(rows).toHaveCount(0);

    await page.getByTestId('link-result-undo').click();
    await expect(status).toHaveText('Link undone');
    await expect(rows).toHaveCount(1);
    await expect(fuel).toBeVisible();
  });

  test('a failed check links nothing until it is retried or overridden, in both places', async ({page}) => {
    const {tag, fuelWord, kroger, fuelCenter} = await seed(page);
    const checkUrl = '**/description-links/check';
    await page.route(checkUrl, (route) => route.fulfill({status: 500, json: {detail: 'Made up failure'}}));

    await page.goto('/merchants?view=unlinked');
    await page.getByLabel('Search unlinked descriptions').fill(tag);
    const rows = page.getByTestId('group-row');
    await expect(rows).toHaveCount(2);
    const store = unlinkedGroup(page, `KROGER ${tag}`);
    await store.getByRole('combobox').fill(kroger.name);
    await store.getByRole('option', {name: kroger.name, exact: true}).click();
    const rowGuard = store.getByTestId('link-guard');
    await expect(rowGuard).toContainText("Couldn't check for look-alikes");
    await expect(rowGuard).toContainText(`Nothing has been linked to ${kroger.name}.`);
    await expect(rows).toHaveCount(2);

    await page.unroute(checkUrl);
    await rowGuard.getByRole('button', {name: 'Try again'}).click();
    await expect(page.locator('app-unlinked-groups').getByTestId('link-result-announcement')).toHaveText(
      `Linked 2 to ${kroger.name} · 2 transactions filled`
    );
    await expect(rows).toHaveCount(1);

    await page.route(checkUrl, (route) => route.fulfill({status: 500, json: {detail: 'Made up failure'}}));
    await page.goto('/merchants');
    const panel = page.getByRole('complementary');
    await page.getByLabel('Search merchants').fill(fuelCenter.name);
    await page.getByTestId('open-merchant').filter({has: page.getByTitle(fuelCenter.name, {exact: true})}).click();
    await panel.getByRole('button', {name: 'Link descriptions'}).click();
    await panel.getByLabel('Search descriptions').fill(tag);
    await panel.getByRole('checkbox', {name: `Select group KROGER ${tag} ${fuelWord} CTR`, exact: true}).check();
    await panel.getByRole('button', {name: 'Link 2 descriptions'}).click();
    const panelGuard = panel.getByTestId('link-guard');
    await expect(panelGuard).toContainText("Couldn't check for look-alikes");
    await expect(panel).toHaveAccessibleName('Link descriptions');

    await panelGuard.getByRole('button', {name: 'Link anyway'}).click();
    await expect(panel.getByTestId('link-result-announcement')).toHaveText(
      `Linked 2 to ${fuelCenter.name} · 2 transactions filled`
    );
    await expect(panel.getByTestId('linked-description')).toHaveCount(2);
  });
});
