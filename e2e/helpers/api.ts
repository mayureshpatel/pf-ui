import {Page} from '@playwright/test';
import {track} from './cleanup';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:8080/api/v1';

/**
 * Gets a fresh access token for the page's session. The app keeps its access token in memory only
 * and restores the session from the HttpOnly `pf_refresh` cookie (PF-899), so there is nothing in
 * storage to read: this exchanges the context's cookie for a token through the real refresh
 * endpoint, which works for the cached shared user and for a freshly registered one alike. The
 * `request` fixture shares the browser context's cookie jar, so no page navigation is needed first.
 */
export async function getAuthToken(page: Page): Promise<string> {
  const response = await page.request.post(`${API_URL}/auth/refresh`);
  if (!response.ok()) {
    throw new Error(`Could not get an access token from the session cookie: ${response.status()} ${await response.text()}`);
  }
  return ((await response.json()) as {token: string}).token;
}

/**
 * Registers a brand-new user through the real UI form (not an API shortcut -- there's no public
 * registration endpoint to call directly; the frontend's honeypot-guarded form is the only path)
 * and leaves the page authenticated as them. Useful for specs that need a guaranteed-clean slate
 * (e.g. dashboard aggregations) rather than fighting the shared dev user's months of accumulated
 * E2E data. Lands on `/dashboard` on success, matching registration.spec.ts's own verified flow.
 */
export async function registerTestUser(page: Page): Promise<{username: string; password: string}> {
  const unique = Date.now();
  const username = `e2e_${unique}`;
  const password = 'RealUserPass1!';

  await page.goto('/register');
  await page.locator('#username').fill(username);
  await page.locator('#email').fill(`${username}@example.com`);
  await page.locator('#password input').fill(password);
  await page.locator('#confirmPassword input').fill(password);
  await page.getByRole('button', {name: 'Create Account'}).click();
  await page.waitForURL(/\/dashboard$/);

  return {username, password};
}

/**
 * Looks up an account by name via the real API. For specs that create an account through the UI
 * (the flow under test) but then need its real id for a follow-up API call -- every other
 * `createTestX` helper returns the id directly since it creates via API in the first place, but
 * there's no UI-driven equivalent, so this fills that one specific gap.
 */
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

/**
 * Creates a fresh, uniquely-named account via the real API (not raw SQL) so each spec run gets
 * its own isolated data and repeated runs against a persistent dev DB don't accumulate cruft on
 * a shared fixture. Returns the exact name too -- it embeds a timestamp, so don't try to
 * reconstruct it from the id alone (both are just numbers and can collide on a prefix match).
 */
export async function createTestAccount(page: Page, namePrefix: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const name = `${namePrefix} ${Date.now()}`;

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

/**
 * Decodes the numeric user id out of the JWT payload's own `userId` claim, mirroring
 * `getUserFromToken` in `pf-ui`'s `jwt.utils.ts`. Needed because some create endpoints (tags
 * among them) require `userId` in the request body itself, not just derived server-side from the
 * `Authorization` header.
 */
async function getAuthenticatedUserId(page: Page): Promise<number> {
  const token = await getAuthToken(page);
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf-8')) as {userId: number};
  return payload.userId;
}

/**
 * Creates a fresh, uniquely-named tag via the real API, mirroring `createTestAccount`.
 */
export async function createTestTag(page: Page, namePrefix: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const name = `${namePrefix} ${Date.now()}`;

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

/**
 * Creates (or overwrites -- the endpoint upserts) a category's budget for a month via the real API.
 */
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

/**
 * Creates a fresh, uniquely-named category via the real API, mirroring `createTestAccount`. The
 * edit-transaction form's `category` field is `Validators.required` (silently blocks submit via
 * `markAllAsTouched()` otherwise, no toast/network call), so any transaction a test plans to
 * re-save through the UI needs a real category id up front -- a brand-new user has none seeded.
 */
export async function createTestCategory(
  page: Page,
  namePrefix: string,
  parentId?: number
): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const name = `${namePrefix} ${Date.now()}`;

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

/**
 * Deletes every category whose name contains `fragment` via the real API, subcategories before
 * their parents (a parent that still has children is refused). For a spec that creates categories
 * through the UI and must not leave them behind when a step fails midway. Best effort: a failure
 * here must never hide the test's own result, so it is swallowed.
 */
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
    // best effort: the page may not be on the app origin any more, or the session may be gone
  }
}

/**
 * Deletes every tag whose name contains `fragment` via the real API. For a spec that creates tags
 * through the UI and must not leave one behind when a step fails midway. Best effort: a failure here
 * must never hide the test's own result, so it is swallowed.
 */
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
    // best effort: the page may not be on the app origin any more, or the session may be gone
  }
}

/**
 * Creates a fresh, uniquely-named (via its description) transaction via the real API, on the
 * given account and category (`categoryId` is optional -- omit it for a deliberately
 * uncategorized transaction, e.g. to trigger the dashboard's UNCATEGORIZED action item). Returns
 * the exact description too -- it embeds a timestamp, so tests can assert against it directly
 * instead of re-deriving it from the id.
 *
 * `amount`/`transactionDate`/`type` default to the values every existing caller already relies
 * on, overridable for specs that need deterministic aggregation values (e.g. dashboard totals).
 */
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

/**
 * Creates `count` accounts via the real API (`namePrefix` suffixed with an index), for spreading
 * a large batch of test transactions across via {@link createTestTransactionsBulk} -- see that
 * function's own doc comment for why a single shared account can't safely take fully-concurrent
 * writes.
 */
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

/**
 * Creates `count` transactions via the real API, one per day counting back from `count - 1` days
 * ago through today, round-robined across `accountIds` and all sharing the same
 * category/description (so they normalize to one merchant and land in one category bucket,
 * regardless of which account each lands on). Fired in concurrent batches -- at `count` in the
 * thousands, a fully sequential loop is impractically slow for a single spec's setup.
 *
 * Round-robining across several accounts, rather than writing every transaction to one, is what
 * makes that concurrency safe: creating a transaction also updates its account's balance under
 * optimistic locking, so a batch of simultaneous writes to the *same* account row spuriously
 * 409s -- spreading them across distinct accounts means no two concurrent requests ever contend
 * for the same row. The very first transaction is still created alone, ahead of the rest: merchant
 * find-or-create has the same shape of race (a batch of brand-new requests for the same not-yet-
 * existing merchant name all race to insert it, and all but one lose to
 * `idx_merchants_user_original_name`) but isn't per-account, so round-robining accounts alone
 * doesn't fix it -- only serializing the one request that actually creates the merchant does.
 *
 * Built for PF-823's row-cap regression coverage (Reports silently dropped everything past the
 * newest 1000 matching transactions) -- `count` should comfortably exceed that to be meaningful.
 */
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

  const dateFor = (dayIndex: number): string => {
    const date = new Date(today);
    date.setDate(date.getDate() - (count - 1 - dayIndex));
    return date.toISOString().split('T')[0];
  };

  const createOne = async (dayIndex: number) => page.request.post(`${API_URL}/transactions`, {
    headers: {Authorization: `Bearer ${token}`},
    data: {
      accountId: accountIds[dayIndex % accountIds.length],
      categoryId,
      amount,
      transactionDate: `${dateFor(dayIndex)}T00:00:00Z`,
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

/**
 * Creates a transaction whose description is exactly `description` (unlike {@link createTestTransaction},
 * which suffixes a timestamp), so several calls form one recurring-detection group.
 */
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

/**
 * Creates a fresh, uniquely-named merchant via the real API, mirroring `createTestAccount`.
 */
export async function createTestMerchant(page: Page, namePrefix: string): Promise<{id: number; name: string}> {
  const token = await getAuthToken(page);
  const userId = await getAuthenticatedUserId(page);
  const name = `${namePrefix} ${Date.now()}`;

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

/**
 * Creates a merchant with exactly the given name via the real API, for tests whose names must
 * relate to each other (PF-986's similar names); `createTestMerchant`'s timestamp suffix would
 * break that. The caller makes the name unique. Tracked for cleanup like `createTestMerchant`.
 */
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

/**
 * Deletes a merchant by id via the real API (its description links go with it). Best effort: a
 * failure here must never hide the test's own result, so it is swallowed.
 */
export async function deleteTestMerchant(page: Page, merchantId: number): Promise<void> {
  const token = await getAuthToken(page);
  await page.request
    .delete(`${API_URL}/merchants/${merchantId}`, {headers: {Authorization: `Bearer ${token}`}})
    .catch(() => undefined);
}

/**
 * Creates a category rule via the real API and tracks it for cleanup (it is deleted before its
 * category). `keyword` should embed a unique token so previews only ever match this test's data.
 * The category must be a subcategory.
 */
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

/**
 * Creates a merchant rule via the real API and tracks it for cleanup (it is deleted before its
 * merchant). The owner comes from the session, so the body carries no user id. `keyword` should embed
 * a unique token so previews only ever match this test's data.
 */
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

/**
 * Links a raw description to a merchant via the real API. The link is removed with its merchant, which
 * the cleanup deletes.
 */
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
