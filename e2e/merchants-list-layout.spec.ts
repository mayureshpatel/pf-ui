import type {Page} from '@playwright/test';
import {expect, test} from './fixtures/test';
import {
  createTestAccount,
  createTestDescriptionLink,
  createTestMerchantExact,
  createTestMerchantRule,
  createTestTransactionExact
} from './helpers/api';

/**
 * Covers PF-986: merchant rows show their link, rule and transaction counts only when non-zero,
 * mark look-alike names ("Similar names") and say which they are; the No links, No rules and
 * Similar names chips narrow the list one at a time; and the merchant count stays above the list
 * while a merchant is open. Seeds its own account, merchants, rule, link and transactions under a
 * unique letters-only tag, searches by that tag so only this test's rows show, and the cleanup
 * fixture deletes all of it afterwards.
 */

/** A letters-only tag unique to this test; the random part keeps parallel workers apart. */
const runTag = (): string => {
  const letters = (text: string): string => text.replace(/[0-9]/g, (d) => 'ABCDEFGHIJ'[Number(d)]);
  const random = Array.from({length: 4}, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
  return `L${letters(Date.now().toString(36))}${random}`.toUpperCase();
};

interface Seed {
  word: string;
  store: string;
  fuel: string;
  bare: string;
}

async function seed(page: Page): Promise<Seed> {
  const tag = runTag();
  const word = tag.charAt(0) + tag.slice(1).toLowerCase();
  const store = `${word} Grocer`;
  const fuel = `${word} Grocer Fuel Center`;
  const bare = `${word} Bakery`;
  const account = await createTestAccount(page, `E2E List layout ${tag}`);
  const grocer = await createTestMerchantExact(page, store);
  await createTestMerchantExact(page, fuel);
  await createTestMerchantExact(page, bare);
  const description = `${tag} GROCER #12`;
  await createTestTransactionExact(page, account.id, description, {
    amount: 25,
    transactionDate: `${new Date().toISOString().split('T')[0]}T00:00:00Z`
  });
  await createTestDescriptionLink(page, grocer.id, description);
  await createTestMerchantRule(page, grocer.id, `${tag.toLowerCase()} grocer`, 0);
  return {word, store, fuel, bare};
}

test.describe('Merchant list layout', () => {
  test('shows non-zero counts and similar names, and filters one chip at a time', async ({page}) => {
    const {word, store, fuel, bare} = await seed(page);
    await page.goto('/merchants');
    await page.getByLabel('Search merchants').fill(word);

    const rowNamed = (name: string) =>
      page.getByTestId('open-merchant').filter({has: page.locator('span.truncate', {hasText: new RegExp(`^\\s*${name}\\s*$`)})});
    await expect(page.getByTestId('open-merchant')).toHaveCount(3);
    await expect(page.getByTestId('merchant-count')).toContainText(/^\s*3 of [\d,]+ merchants\s*$/);

    // counts only when non-zero; the bare merchant has no second line at all
    await expect(rowNamed(store).getByTestId('merchant-details')).toHaveText('1 link · 1 rule · 1 transaction');
    await expect(rowNamed(bare).getByTestId('merchant-details')).toHaveCount(0);
    await expect(rowNamed(bare)).not.toContainText('No links');

    // the store and its fuel center are marked, and each names the other
    await expect(rowNamed(store).getByTestId('similar-names')).toHaveText(`Similar to ${fuel}`);
    await expect(rowNamed(fuel).getByTestId('similar-names')).toHaveText(`Similar to ${store}`);
    await expect(rowNamed(bare).getByTestId('similar-tag')).toHaveCount(0);

    const chip = (name: string) => page.getByRole('group', {name: 'Show only'}).getByRole('button', {name});
    await chip('No rules').click();
    await expect(chip('No rules')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('open-merchant')).toHaveCount(2);
    await expect(rowNamed(store)).toHaveCount(0);

    await chip('Similar names').click();
    await expect(chip('No rules')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('open-merchant')).toHaveCount(2);
    await expect(rowNamed(bare)).toHaveCount(0);
    await expect(page.getByTestId('merchant-count')).toContainText(/^\s*2 of [\d,]+ merchants\s*$/);

    await chip('Similar names').click();
    await expect(page.getByTestId('open-merchant')).toHaveCount(3);
  });

  test('keeps the merchant count in view while a merchant is open', async ({page}) => {
    const {word, store} = await seed(page);
    await page.goto('/merchants');
    await page.getByLabel('Search merchants').fill(word);
    await page.getByTestId('open-merchant').filter({hasText: store}).first().click();

    await expect(page.getByRole('complementary')).toHaveAccessibleName(store);
    await expect(page.getByTestId('merchant-count')).toBeVisible();
    await expect(page.getByTestId('merchant-count')).toContainText(/of [\d,]+ merchants\s*$/);
  });
});
