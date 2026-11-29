import type {Page} from '@playwright/test';
import {expect, test} from './fixtures/test';
import {
  createTestAccount,
  createTestMerchant,
  createTestMerchantRule,
  createTestTransactionExact
} from './helpers/api';
import {trackMerchantRuleByKeyword} from './helpers/cleanup';

/**
 * Covers PF-985: a merchant's panel stacks Details, Rules and Linked descriptions; Rules lists the
 * merchant's rules with their match counts, warns when another merchant wins some of the matches
 * (naming it and the reason, with the descriptions on request), and adds, edits and deletes rules
 * in place. The Rules tab shows the same counts, and each row's merchant opens that merchant's
 * panel. Seeds its own account, merchants, rules and transactions under a unique letters-only tag,
 * so the counts only ever see this test's data; the cleanup fixture deletes all of it, and the rule
 * made through the UI, afterwards.
 */

/** A letters-only tag unique to this test; the random part keeps parallel workers apart. */
const runTag = (): string => {
  const letters = (text: string): string => text.replace(/[0-9]/g, (d) => 'ABCDEFGHIJ'[Number(d)]);
  const random = Array.from({length: 4}, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
  return `P${letters(Date.now().toString(36))}${random}`.toUpperCase();
};

interface Seed {
  storeKey: string;
  kroger: {id: number; name: string};
  fuelCenter: {id: number; name: string};
}

async function seed(page: Page): Promise<Seed> {
  const tag = runTag();
  const word = tag.charAt(0) + tag.slice(1).toLowerCase();
  const account = await createTestAccount(page, `E2E Panel rules ${tag}`);
  const today = new Date().toISOString().split('T')[0];
  for (const description of [
    `KROGER ${tag} #431`,
    `KROGER ${tag} #12`,
    `KROGER ${tag} FUEL CTR #1`,
    `KROGER ${tag} FUEL CTR #2`
  ]) {
    await createTestTransactionExact(page, account.id, description, {
      amount: 25,
      transactionDate: `${today}T00:00:00Z`
    });
  }
  const kroger = await createTestMerchant(page, `Kroger ${word}`);
  const fuelCenter = await createTestMerchant(page, `Kroger ${word} Fuel Center`);
  const storeKey = `kroger ${tag.toLowerCase()}`;
  await createTestMerchantRule(page, kroger.id, storeKey, 0);
  // the fuel center's longer keyword wins the fuel descriptions the store keyword also matches
  await createTestMerchantRule(page, fuelCenter.id, `${storeKey} fuel`, 0);
  return {storeKey, kroger, fuelCenter};
}

test.describe('Merchant panel rules', () => {
  test('lists the rules with counts and losses, and adds, edits and deletes one in place', async ({page}) => {
    const {storeKey, kroger, fuelCenter} = await seed(page);
    await page.goto('/merchants');
    await page.getByLabel('Search merchants').fill(kroger.name);
    await page.getByTestId('open-merchant').filter({hasText: kroger.name}).filter({hasNotText: 'Fuel'}).click();

    const panel = page.getByRole('complementary');
    await expect(panel).toHaveAccessibleName(kroger.name);
    await expect(panel.getByRole('heading', {level: 3})).toHaveText(['Details', 'Rules', 'Linked descriptions']);

    // The store rule matches all four descriptions, and loses the two fuel ones
    const rules = panel.getByTestId('merchant-rule');
    await expect(rules).toHaveCount(1);
    await expect(rules.first().getByTestId('rule-match-count')).toHaveText('Matches 4 descriptions · 4 transactions');
    const loss = rules.first().getByTestId('rule-loss');
    await expect(loss).toContainText(`${fuelCenter.name} wins on 2 descriptions: longer keywords`);
    await loss.getByRole('button', {name: 'Show descriptions'}).click();
    await expect(loss.getByTestId('rule-loss-descriptions').getByRole('listitem')).toHaveCount(2);

    // Add a rule in place
    const newKeyword = `${storeKey} mkt`;
    await panel.getByTestId('rules-add').click();
    const form = panel.getByTestId('rule-inline-form');
    await expect(form.getByLabel('Keywords')).toBeFocused();
    await form.getByLabel('Keywords').fill(newKeyword);
    await form.getByTestId('rule-inline-save').click();
    await trackMerchantRuleByKeyword(page, newKeyword);
    await expect(page.getByText('Rule added')).toBeVisible();
    await expect(rules).toHaveCount(2);
    const added = rules.filter({hasText: newKeyword});
    await expect(added.getByTestId('rule-match-count')).toHaveText('Matches nothing yet');

    // Edit it: a priority shows on the row
    await added.locator('[data-rule-row]').click();
    await form.getByLabel('Priority').fill('4');
    await form.getByTestId('rule-inline-save').click();
    await expect(page.getByText('Rule saved')).toBeVisible();
    await expect(added).toContainText('Priority 4');

    // Delete it after confirming
    await added.locator('[data-rule-row]').click();
    await form.getByTestId('rule-inline-delete').click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.getByText('Rule deleted')).toBeVisible();
    await expect(rules).toHaveCount(1);
  });

  test("shows counts on the Rules tab and opens a row's merchant in its panel", async ({page}) => {
    const {storeKey, fuelCenter} = await seed(page);
    await page.goto('/merchants?view=rules');
    await page.getByLabel('Search rules').fill(`${storeKey} fuel`);
    const row = page.locator('li').filter({has: page.getByTestId('rule-open-merchant')}).filter({hasText: fuelCenter.name});
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('rule-match-count')).toHaveText('Matches 2 descriptions · 2 transactions');

    await row.getByRole('button', {name: `Open ${fuelCenter.name}`}).click();
    await expect(page).not.toHaveURL(/view=rules/);
    const panel = page.getByRole('complementary');
    await expect(panel).toHaveAccessibleName(fuelCenter.name);
    await expect(panel.getByTestId('merchant-rule')).toHaveCount(1);
    await expect(panel.getByTestId('rule-loss')).toHaveCount(0);
  });
});
