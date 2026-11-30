import { APIRequestContext, APIResponse, BrowserContext, Page } from '@playwright/test';
import { accessToken, API_URL, forgetAccessToken } from './auth';

export type CreatedKind =
  'transaction' | 'budget' | 'tag' | 'category' | 'merchant' | 'account' | 'rule' | 'merchant-rule';

interface Created {
  kind: CreatedKind;
  id: number;
}

interface ListedTransaction {
  id: number;
  account?: { id: number } | null;
}

const created = new WeakMap<BrowserContext, Created[]>();

export function track(page: Page, kind: CreatedKind, id: number): void {
  const list = created.get(page.context()) ?? [];
  if (list.some((item) => item.kind === kind && item.id === id)) return;
  list.push({ kind, id });
  created.set(page.context(), list);
}

export function takeTracked(context: BrowserContext): Created[] {
  const list = created.get(context) ?? [];
  created.delete(context);
  return list;
}

function describe(items: Created[]): string {
  return items.map((item) => `${item.kind} ${item.id}`).join(', ');
}

function removed(response: APIResponse | null): boolean {
  return !!response && (response.ok() || [403, 404].includes(response.status()));
}

export async function cleanupTracked(
  context: BrowserContext,
  request: APIRequestContext,
): Promise<void> {
  const items = takeTracked(context);
  if (items.length === 0) return;
  let token: string;
  try {
    token = await accessToken(context);
  } catch (error) {
    throw new Error(
      `E2E cleanup could not authenticate, so these rows were left on the account: ` +
        `${describe(items)}. Remove them with python3 e2e/leftovers.py --apply. Cause: ${String(error)}`,
    );
  }
  const failures: string[] = [];
  const send = async (
    call: (headers: Record<string, string>) => Promise<APIResponse>,
  ): Promise<APIResponse | null> => {
    const response = await call({ Authorization: `Bearer ${token}` }).catch(() => null);
    if (response?.status() !== 401) return response;
    forgetAccessToken(context);
    try {
      token = await accessToken(context);
    } catch {
      return response;
    }
    return call({ Authorization: `Bearer ${token}` }).catch(() => null);
  };
  const remove = async (path: string): Promise<void> => {
    const response = await send((headers) => request.delete(`${API_URL}/${path}`, { headers }));
    if (!removed(response)) failures.push(`${path} (${response?.status() ?? 'no response'})`);
  };
  const ids = (kind: CreatedKind) =>
    items.filter((item) => item.kind === kind).map((item) => item.id);

  const bulkDelete = async (transactionIds: number[]): Promise<void> => {
    const response = await send((headers) =>
      request.delete(`${API_URL}/transactions/bulk`, { headers, data: transactionIds }),
    );
    if (!removed(response)) {
      failures.push(
        `transactions ${transactionIds.join(', ')} (${response?.status() ?? 'no response'})`,
      );
    }
  };
  const tracked = ids('transaction');
  if (tracked.length > 0) await bulkDelete(tracked);
  for (const accountId of ids('account')) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const listed = await send((headers) =>
        request.get(`${API_URL}/transactions?accountId=${accountId}&size=1000`, { headers }),
      );
      if (!listed?.ok()) {
        failures.push(
          `transactions of account ${accountId} (${listed?.status() ?? 'no response'})`,
        );
        break;
      }
      const rows = ((await listed.json()) as { content?: ListedTransaction[] }).content ?? [];
      const own = rows.filter((row) => row.account?.id === accountId);
      if (own.length === 0) break;
      await bulkDelete(own.map((row) => row.id));
    }
  }

  for (const id of ids('rule')) await remove(`category-rules/${id}`);
  for (const id of ids('budget')) await remove(`budgets/${id}`);
  for (const id of ids('tag')) await remove(`tags/${id}`);
  for (const id of ids('category').reverse()) await remove(`categories/${id}`);
  for (const id of ids('merchant-rule')) await remove(`merchant-rules/${id}`);
  for (const id of ids('merchant')) await remove(`merchants/${id}`);
  for (const id of ids('account')) await remove(`accounts/${id}`);

  if (failures.length > 0) {
    throw new Error(
      `E2E cleanup could not remove: ${failures.join('; ')}. ` +
        'Remove them with python3 e2e/leftovers.py --apply.',
    );
  }
}

export async function trackByName(
  page: Page,
  kind: 'account' | 'merchant' | 'tag',
  name: string,
): Promise<void> {
  const token = await accessToken(page.context());
  const path = { account: 'accounts', merchant: 'merchants', tag: 'tags' }[kind];
  const response = await page.request
    .get(`${API_URL}/${path}`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => null);
  if (!response?.ok()) return;
  const body = (await response.json()) as
    { id: number; name: string }[] | { content: { id: number; name: string }[] };
  const rows = Array.isArray(body) ? body : body.content;
  const match = rows.find((row) => row.name === name);
  if (match) track(page, kind, match.id);
}

export async function trackEveryBudget(page: Page): Promise<void> {
  const token = await accessToken(page.context());
  const response = await page.request
    .get(`${API_URL}/budgets/all?size=1000`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => null);
  if (!response?.ok()) {
    throw new Error(`Could not list budgets to clean up: ${response?.status() ?? 'no response'}`);
  }
  const body = (await response.json()) as { content?: { id: number }[] };
  for (const budget of body.content ?? []) track(page, 'budget', budget.id);
}

export async function trackRuleByKeyword(page: Page, keyword: string): Promise<void> {
  const token = await accessToken(page.context());
  const response = await page.request
    .get(`${API_URL}/category-rules`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => null);
  if (!response?.ok()) return;
  const rules = (await response.json()) as { id: number; keywords: string[] }[];
  for (const rule of rules.filter((r) => r.keywords.includes(keyword)))
    track(page, 'rule', rule.id);
}

export async function trackMerchantRuleByKeyword(page: Page, keyword: string): Promise<void> {
  const token = await accessToken(page.context());
  const response = await page.request
    .get(`${API_URL}/merchant-rules`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => null);
  if (!response?.ok()) return;
  const rules = (await response.json()) as { id: number; keywords: string[] }[];
  for (const rule of rules.filter((r) => r.keywords.includes(keyword)))
    track(page, 'merchant-rule', rule.id);
}
