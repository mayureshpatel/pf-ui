import {Locator, Page} from '@playwright/test';
import {accessToken, API_URL, forgetAccessToken, rateLimitDeadline, waitOutRateLimit} from './auth';
import {track} from './cleanup';

const pad = (n: number): string => String(n).padStart(2, '0');

const formatDay = (day: Date): string =>
  `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

export function localDay(offsetDays = 0, from: Date = new Date()): string {
  return formatDay(new Date(from.getFullYear(), from.getMonth(), from.getDate() + offsetDays));
}

export function localMonthDay(monthOffset: number, day: number, from: Date = new Date()): string {
  return formatDay(new Date(from.getFullYear(), from.getMonth() + monthOffset, day));
}

export const noonUtc = (day: string): string => `${day}T12:00:00Z`;

const uniqueStamp = (): string => `${Date.now()}${Math.floor(Math.random() * 1e6).toString().padStart(6, '0')}`;

export async function getAuthToken(page: Page): Promise<string> {
  return accessToken(page.context());
}

export async function registerTestUser(page: Page): Promise<{username: string; password: string}> {
  const username = `e2e_${uniqueStamp()}`;
  const password = 'RealUserPass1!';

  await page.goto('/register');
  await page.locator('#username').fill(username);
  await page.locator('#email').fill(`${username}@example.com`);
  await page.locator('#password').fill(password);
  await page.locator('#confirmPassword').fill(password);
  const deadline = rateLimitDeadline();
  for (;;) {
    const registered = page.waitForResponse(
      (response) => response.url().endsWith('/auth/register') && response.request().method() === 'POST'
    );
    await page.getByRole('button', {name: 'Create Account'}).click();
    if ((await registered).status() !== 429) break;
    await waitOutRateLimit(deadline, `Registering e2e user ${username}`);
  }
  forgetAccessToken(page.context());
  await page.waitForURL(/\/dashboard$/);

  return {username, password};
}

export async function findAccountByName(page: Page, name: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const response = await page.request.get(`${API_URL}/accounts`, {
    headers: {Authorization: `Bearer ${token}`}
  });

  if (!response.ok()) {
    throw new Error(`Failed to list accounts: ${response.status()} ${await response.text()}`);
  }

  const accounts: {id: number; name: string}[] = await response.json();
  const account = accounts.find((a) => a.name === name);
  if (!account) {
    throw new Error(`No account named "${name}" found via GET /accounts.`);
  }
  return account;
}

export async function createTestAccount(page: Page, namePrefix: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const name = `${namePrefix} ${uniqueStamp()}`;

  const response = await page.request.post(`${API_URL}/accounts`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {
      name,
      type: 'CHECKING',
      startingBalance: 1000,
      currencyCode: 'USD',
      bankName: 'STANDARD'
    }
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test account: ${response.status()} ${await response.text()}`);
  }

  const id = (await response.json()) as number;
  track(page, 'account', id);
  return {id, name};
}

async function getAuthenticatedUserId(page: Page): Promise<number> {
  const token = await getAuthToken(page);
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf-8')) as {userId: number};
  return payload.userId;
}

export async function createTestTag(page: Page, namePrefix: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const name = `${namePrefix} ${uniqueStamp()}`;

  const response = await page.request.post(`${API_URL}/tags`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {name, color: '#3b82f6', userId}
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test tag: ${response.status()} ${await response.text()}`);
  }

  const id = (await response.json()) as number;
  track(page, 'tag', id);
  return {id, name};
}

export async function createTestBudget(
  page: Page,
  categoryId: number,
  amount: number,
  month: number,
  year: number
): Promise<number> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);

  const response = await page.request.post(`${API_URL}/budgets`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {userId, categoryId, amount, month, year}
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test budget: ${response.status()} ${await response.text()}`);
  }

  const id = (await response.json()) as number;
  track(page, 'budget', id);
  return id;
}

export async function createTestCategory(
  page: Page,
  namePrefix: string,
  parentId?: number
): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const name = `${namePrefix} ${uniqueStamp()}`;

  const response = await page.request.post(`${API_URL}/categories`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {name, userId, parentId}
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test category: ${response.status()} ${await response.text()}`);
  }

  const id = (await response.json()) as number;
  track(page, 'category', id);
  return {id, name};
}

export async function deleteTestCategoriesContaining(page: Page, fragment: string): Promise<void> {
  try {
    const token = await getAuthToken(page);
    const headers = {Authorization: `Bearer ${token}`};
    const listed = await page.request.get(`${API_URL}/categories`, {headers});
    if (!listed.ok()) return;
    const categories = (await listed.json()) as {id: number; name: string; parent?: {id: number} | null}[];
    const mine = categories.filter((c) => c.name.includes(fragment));
    const children = mine.filter((c) => c.parent);
    const parents = mine.filter((c) => !c.parent);
    for (const category of [...children, ...parents]) {
      await page.request.delete(`${API_URL}/categories/${category.id}`, {headers}).catch(() => undefined);
    }
  } catch {
  }
}

export async function deleteTestTagsContaining(page: Page, fragment: string): Promise<void> {
  try {
    const token = await getAuthToken(page);
    const headers = {Authorization: `Bearer ${token}`};
    const listed = await page.request.get(`${API_URL}/tags`, {headers});
    if (!listed.ok()) return;
    const tags = (await listed.json()) as {id: number; name: string}[];
    for (const tag of tags.filter((t) => t.name.includes(fragment))) {
      await page.request.delete(`${API_URL}/tags/${tag.id}`, {headers}).catch(() => undefined);
    }
  } catch {
  }
}

export async function createTestTransaction(
  page: Page,
  accountId: number,
  categoryId: number | undefined,
  descriptionPrefix: string,
  options?: {amount?: number; transactionDate?: string; type?: 'EXPENSE' | 'INCOME' | 'TRANSFER'; merchantId?: number}
): Promise<{id: number; description: string}> {
  const token = await getAuthToken(page);
  const description = `${descriptionPrefix} ${Date.now()}`;

  const response = await page.request.post(`${API_URL}/transactions`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {
      accountId,
      categoryId,
      amount: options?.amount ?? 42.5,
      transactionDate: options?.transactionDate ?? '2026-01-15T00:00:00Z',
      description,
      type: options?.type ?? 'EXPENSE',
      merchantId: options?.merchantId
    }
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test transaction: ${response.status()} ${await response.text()}`);
  }

  const id = (await response.json()) as number;
  track(page, 'transaction', id);
  return {id, description};
}

export async function createTestAccountsBulk(
  page: Page,
  namePrefix: string,
  count: number
): Promise<{id: number; name: string}[]> {
  const accounts: {id: number; name: string}[] = [];
  for (let i = 0; i < count; i++) {
    accounts.push(await createTestAccount(page, `${namePrefix} ${i}`));
  }
  return accounts;
}

export async function createTestTransactionsBulk(
  page: Page,
  accountIds: number[],
  categoryId: number,
  descriptionPrefix: string,
  count: number,
  amount: number,
  merchantId?: number
): Promise<void> {
  const token = await getAuthToken(page);
  const today = new Date();
  const batchSize = 20;

  const dateFor = (dayIndex: number): string => localDay(dayIndex - (count - 1), today);

  const createOne = async (dayIndex: number) => page.request.post(`${API_URL}/transactions`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {
      accountId: accountIds[dayIndex % accountIds.length],
      categoryId,
      amount,
      transactionDate: noonUtc(dateFor(dayIndex)),
      description: descriptionPrefix,
      type: 'EXPENSE',
      merchantId
    }
  });

  const first = await createOne(0);
  if (!first.ok()) {
    throw new Error(`Failed to bulk-create test transaction: ${first.status()} ${await first.text()}`);
  }

  for (let batchStart = 1; batchStart < count; batchStart += batchSize) {
    const batch = Array.from(
      {length: Math.min(batchSize, count - batchStart)},
      (_, i) => createOne(batchStart + i)
    );

    const responses = await Promise.all(batch);
    for (const response of responses) {
      if (!response.ok()) {
        throw new Error(`Failed to bulk-create test transaction: ${response.status()} ${await response.text()}`);
      }
    }
  }
}

export async function createTestTransactionExact(
  page: Page,
  accountId: number,
  description: string,
  options: {amount: number; transactionDate: string}
): Promise<number> {
  const token = await getAuthToken(page);
  const response = await page.request.post(`${API_URL}/transactions`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {accountId, amount: options.amount, transactionDate: options.transactionDate, description, type: 'EXPENSE'}
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test transaction: ${response.status()} ${await response.text()}`);
  }
  const id = (await response.json()) as number;
  track(page, 'transaction', id);
  return id;
}

export async function createTestMerchant(page: Page, namePrefix: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const name = `${namePrefix} ${uniqueStamp()}`;

  const response = await page.request.post(`${API_URL}/merchants`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {name, userId}
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test merchant: ${response.status()} ${await response.text()}`);
  }
  const id = (await response.json()) as number;
  track(page, 'merchant', id);
  return {id, name};
}

export async function createTestMerchantExact(page: Page, name: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const response = await page.request.post(`${API_URL}/merchants`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {name, userId}
  });
  if (!response.ok()) {
    throw new Error(`Failed to create test merchant: ${response.status()} ${await response.text()}`);
  }
  const id = (await response.json()) as number;
  track(page, 'merchant', id);
  return {id, name};
}

export async function deleteTestMerchant(page: Page, merchantId: number): Promise<void> {
  const token = await getAuthToken(page);
  await page.request
    .delete(`${API_URL}/merchants/${merchantId}`, {headers: {Authorization: `Bearer ${token}`}})
    .catch(() => undefined);
}

export async function createTestCategoryRule(
  page: Page,
  categoryId: number,
  keyword: string,
  priority: number,
  options?: {matchType?: 'AND' | 'OR'; minAmount?: number; maxAmount?: number}
): Promise<number> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);

  const response = await page.request.post(`${API_URL}/category-rules`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {
      userId,
      categoryId,
      keywords: [keyword],
      matchType: options?.matchType ?? 'OR',
      priority,
      minAmount: options?.minAmount,
      maxAmount: options?.maxAmount
    }
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test category rule: ${response.status()} ${await response.text()}`);
  }
  const id = (await response.json()) as number;
  track(page, 'rule', id);
  return id;
}

export async function createTestMerchantRule(
  page: Page,
  merchantId: number,
  keyword: string,
  priority: number,
  options?: {matchType?: 'AND' | 'OR'; minAmount?: number; maxAmount?: number}
): Promise<number> {
  const token = await getAuthToken(page);

  const response = await page.request.post(`${API_URL}/merchant-rules`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {
      merchantId,
      keywords: [keyword],
      matchType: options?.matchType ?? 'OR',
      priority,
      minAmount: options?.minAmount,
      maxAmount: options?.maxAmount
    }
  });

  if (!response.ok()) {
    throw new Error(`Failed to create test merchant rule: ${response.status()} ${await response.text()}`);
  }
  const id = (await response.json()) as number;
  track(page, 'merchant-rule', id);
  return id;
}

export async function createTestDescriptionLink(page: Page, merchantId: number, description: string): Promise<void> {
  const token = await getAuthToken(page);
  const response = await page.request.post(`${API_URL}/merchants/${merchantId}/description-links`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {description}
  });
  if (!response.ok()) {
    throw new Error(`Failed to create test description link: ${response.status()} ${await response.text()}`);
  }
}

export function uniqueWord(prefix: string): string {
  const letters = Array.from({length: 6}, () => String.fromCharCode(65 + Math.floor(Math.random() * 26)));
  return `${prefix}${letters.join('')}`;
}

export function unlinkedGroup(page: Page, name: string): Locator {
  return page
    .getByTestId('group-row')
    .filter({has: page.getByTestId('group-name').getByText(name, {exact: true})});
}
