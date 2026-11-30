import { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { trackRuleByKeyword } from './helpers/cleanup';
import {
  createTestAccount,
  createTestCategory,
  createTestCategoryRule,
  createTestTransaction,
  createTestTransactionExact,
  getAuthToken,
} from './helpers/api';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:8080/api/v1';

interface Seed {
  token: string;
  sharedKeyword: string;
  accountId: number;
  plain: string;
  conflicting: string;
  categorized: string;
  target: { id: number; name: string };
  other: { id: number; name: string };
  higherKeyword: string;
}

const HIGHER_PRIORITY = 50;

async function seed(page: Page, token: string): Promise<Seed> {
  const account = await createTestAccount(page, 'E2E Rule Account');
  const parent = await createTestCategory(page, 'E2E Rule Parent');
  const target = await createTestCategory(page, 'E2E Rule Target', parent.id);
  const other = await createTestCategory(page, 'E2E Rule Other', parent.id);

  const plain = `E2E Rule ${token} COFFEE #101`;
  const conflicting = `E2E Rule ${token} COFFEE #202`;
  await createTestTransactionExact(page, account.id, plain, {
    amount: 4.5,
    transactionDate: '2026-01-10T00:00:00Z',
  });
  await createTestTransactionExact(page, account.id, conflicting, {
    amount: 5.5,
    transactionDate: '2026-01-11T00:00:00Z',
  });
  const categorized = await createTestTransaction(
    page,
    account.id,
    other.id,
    `E2E Rule ${token} COFFEE #303`,
    { amount: 6.5, transactionDate: '2026-01-12T00:00:00Z' },
  );

  const higherKeyword = `${token} COFFEE #202`;
  await createTestCategoryRule(page, other.id, higherKeyword, HIGHER_PRIORITY);

  return {
    token,
    sharedKeyword: `E2E Rule ${token} COFFEE`,
    accountId: account.id,
    plain,
    conflicting,
    categorized: categorized.description,
    target,
    other,
    higherKeyword,
  };
}

async function openTransactionsFor(page: Page, token: string): Promise<void> {
  await page.goto('/transactions');
  const allTime = page.waitForResponse(
    (response) =>
      response.url().includes('/transactions') &&
      !response.url().includes('description=') &&
      response.request().method() === 'GET',
  );
  await page.getByRole('button', { name: 'All time', exact: true }).click();
  await allTime;
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const filtered = page.waitForResponse(
    (response) =>
      response.url().includes('/transactions') &&
      response.url().includes(token) &&
      response.request().method() === 'GET',
  );
  await page.getByRole('searchbox', { name: 'Search description or merchant' }).fill(token);
  await filtered;
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

function rowOf(page: Page, description: string): Locator {
  return page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: description, exact: true }) });
}

function toolbarCreateRule(page: Page): Locator {
  return page.getByTestId('toolbar-create-rule');
}

async function createRuleFromRow(page: Page, description: string): Promise<void> {
  await rowOf(page, description).getByRole('checkbox').click();
  await toolbarCreateRule(page).click();
}

function matchRow(page: Page, text: string): Locator {
  return page.locator('app-rule-match-list [data-match-row]').filter({ hasText: text });
}

async function chooseCategory(page: Page, panel: Locator, categoryName: string): Promise<void> {
  await panel.getByRole('combobox', { name: 'Category' }).click();
  await page.getByRole('option', { name: categoryName }).click();
}

test.describe('Create a category rule from a transaction', () => {
  test.describe.configure({ mode: 'serial' });

  let token: string;

  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    token = `r${Date.now().toString(36)}${testInfo.testId.replace(/\W/g, '').slice(0, 6)}`;
  });

  test('from an uncategorized row: prefilled keyword, match preview with a conflict, saved without applying', async ({
    page,
  }) => {
    await page.goto('/transactions');
    const data = await seed(page, token);
    await openTransactionsFor(page, token);

    try {
      await test.step('Filter to uncategorized: only the two uncategorized rows remain', async () => {
        await page.getByRole('tab', { name: /Needs a category/ }).click();
        await expect(rowOf(page, data.plain)).toBeVisible();
        await expect(rowOf(page, data.conflicting)).toBeVisible();
        await expect(page.getByText(new RegExp(`${data.token} COFFEE #303`))).toHaveCount(0);
      });

      const panel = page.getByRole('complementary', { name: 'Create rule' });
      const keywords = panel.locator('#rule-keywords');

      await test.step('Tick the row and use Create rule: titled panel, keyword prefilled and focused', async () => {
        await createRuleFromRow(page, data.plain);
        await expect(panel).toBeVisible();
        await expect(panel.getByRole('heading', { name: 'Create rule' })).toBeVisible();
        await expect(keywords).toHaveValue(data.plain);
        await expect(keywords).toBeFocused();
        await expect(page.locator('app-rule-match-list [data-match-row]')).toHaveCount(1);
      });

      await test.step('Widen the keyword to the shared prefix: three matches with a verdict each', async () => {
        await keywords.fill(data.sharedKeyword);
        const summary = page.getByTestId('match-summary');
        await expect(summary).toContainText('3 matches');
        await expect(summary).toContainText('1 will be categorized by this rule');
        await expect(summary).toContainText('1 would lose to another rule');
        await expect(summary).toContainText('1 already categorized - the rule leaves them alone');
        await expect(page.locator('app-rule-match-list [data-match-row]')).toHaveCount(3);

        await expect(matchRow(page, '#101')).toContainText('Will be categorized');
        await expect(matchRow(page, '#202')).toContainText(
          `Loses to a rule with keyword "${data.higherKeyword}" (priority ${HIGHER_PRIORITY})`,
        );
        await expect(matchRow(page, '#303')).toContainText(
          'Already categorized - the rule leaves it alone',
        );
      });

      await test.step('Choose a category, untick the row and add the rule: the panel closes, the page stays as it was', async () => {
        await chooseCategory(page, panel, data.target.name);
        const update = panel.getByRole('checkbox', { name: `Update ${data.plain}` });
        await expect(update).toBeChecked();
        await update.click();
        await expect(update).not.toBeChecked();
        await panel.getByRole('button', { name: 'Add rule, no transactions changed' }).click();
        try {
          await expect(page.getByText('Rule added, no transactions changed')).toBeVisible();
        } finally {
          await trackRuleByKeyword(page, data.sharedKeyword);
        }
        await expect(panel).toBeHidden();

        await expect(page.getByRole('tab', { name: /Needs a category/ })).toHaveAttribute(
          'aria-selected',
          'true',
        );
        await expect(
          page.getByRole('searchbox', { name: 'Search description or merchant' }),
        ).toHaveValue(token);
        await expect(rowOf(page, data.plain)).toBeVisible();
        await expect(rowOf(page, data.conflicting)).toBeVisible();
      });

      await test.step('The rule was only stored: the matched transactions are still uncategorized', async () => {
        const response = await page.request.get(
          `${API_URL}/transactions?accountId=${data.accountId}&size=100`,
          { headers: { Authorization: `Bearer ${await getAuthToken(page)}` } },
        );
        expect(response.ok()).toBeTruthy();
        const rows = (
          (await response.json()) as {
            content: { description: string; category: { id: number } | null }[];
          }
        ).content;
        for (const description of [data.plain, data.conflicting]) {
          const row = rows.find((r) => r.description === description);
          expect(row, description).toBeDefined();
          expect(row?.category, description).toBeNull();
        }
      });

      await test.step('The rule exists, with the chosen category, and Settings lists it', async () => {
        const response = await page.request.get(`${API_URL}/category-rules`, {
          headers: { Authorization: `Bearer ${await getAuthToken(page)}` },
        });
        const rules = (await response.json()) as {
          keywords: string[];
          category: { id: number } | null;
          priority: number;
        }[];
        const created = rules.find((r) => r.keywords.includes(data.sharedKeyword));
        expect(created?.category?.id).toBe(data.target.id);
        expect(created?.priority).toBe(0);

        await page.goto('/settings?section=rules');
        await page.getByLabel('Search rules').fill(data.sharedKeyword);
        const row = page.locator('[data-rule-row]', { hasText: data.sharedKeyword });
        await expect(row).toContainText(data.target.name);
      });
    } finally {
      await trackRuleByKeyword(page, data.sharedKeyword);
    }
  });

  test('from several selected rows: keyword starts empty and the selection is listed', async ({
    page,
  }) => {
    await page.goto('/transactions');
    const data = await seed(page, token);
    await openTransactionsFor(page, token);

    await test.step('Select two rows', async () => {
      await rowOf(page, data.plain).getByRole('checkbox').click();
      await rowOf(page, data.conflicting).getByRole('checkbox').click();
      await expect(
        page.getByRole('region', { name: 'Bulk actions for 2 selected transactions' }),
      ).toBeVisible();
    });

    const panel = page.getByRole('complementary', { name: 'Create rule' });

    await test.step('Toolbar Create rule: empty keyword, prompt, and the two selected rows', async () => {
      await toolbarCreateRule(page).click();
      await expect(panel).toBeVisible();
      await expect(panel.locator('#rule-keywords')).toHaveValue('');
      await expect(panel.locator('#rule-keywords')).toBeFocused();
      await expect(
        panel.getByText('Type a keyword to see which transactions it would match'),
      ).toBeVisible();
      const selected = panel.getByRole('list', { name: 'Selected transactions' });
      await expect(selected.getByRole('listitem')).toHaveCount(2);
      await expect(selected).toContainText(data.plain);
      await expect(selected).toContainText(data.conflicting);
    });

    await test.step('Closing the untouched form keeps the selection', async () => {
      await panel.getByRole('button', { name: 'Close' }).click();
      await expect(panel).toBeHidden();
      await expect(
        page.getByRole('region', { name: 'Bulk actions for 2 selected transactions' }),
      ).toBeVisible();
    });
  });

  test('Settings: the Category rules form shows the match list while typing a keyword', async ({
    page,
  }) => {
    await page.goto('/settings?section=rules');
    const data = await seed(page, token);
    await page.reload();

    await page.getByRole('button', { name: 'Add rule' }).first().click();
    const panel = page.getByRole('complementary', { name: 'Add rule' });
    await panel.locator('#rule-keywords').fill(data.sharedKeyword);

    const list = page.locator('app-rule-match-list');
    await expect(list.getByTestId('match-summary')).toContainText('3 matches');
    await expect(list.locator('[data-match-row]')).toHaveCount(3);
    await expect(matchRow(page, '#202')).toContainText(
      `Loses to a rule with keyword "${data.higherKeyword}"`,
    );
    await expect(matchRow(page, '#303')).toContainText('Already categorized');
    const rules = await page.request.get(`${API_URL}/category-rules`, {
      headers: { Authorization: `Bearer ${await getAuthToken(page)}` },
    });
    expect(
      ((await rules.json()) as { keywords: string[] }[]).some((r) =>
        r.keywords.includes(data.sharedKeyword),
      ),
    ).toBe(false);
  });

  test('keyboard: focus lands in the keyword field and returns to Create rule on Escape', async ({
    page,
  }) => {
    await page.goto('/transactions');
    const data = await seed(page, token);
    await openTransactionsFor(page, token);

    await rowOf(page, data.plain).getByRole('checkbox').click();
    const action = toolbarCreateRule(page);
    await expect(action).toBeEnabled();
    await action.focus();
    await page.keyboard.press('Enter');

    const panel = page.getByRole('complementary', { name: 'Create rule' });
    await expect(panel.locator('#rule-keywords')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(action).toBeFocused();
  });
});
