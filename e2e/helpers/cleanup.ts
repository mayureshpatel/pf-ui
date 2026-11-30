import { APIRequestContext, BrowserContext, Page } from '@playwright/test';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:8080/api/v1';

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

async function sharedUserToken(context: BrowserContext): Promise<string | null> {
  const response = await context.request.post(`${API_URL}/auth/refresh`).catch(() => null);
  if (!response?.ok()) return null;
  return ((await response.json()) as { token: string }).token;
}

async function remove(
  request: APIRequestContext,
  headers: Record<string, string>,
  path: string,
): Promise<void> {
  await request.delete(`${API_URL}/${path}`, { headers }).catch(() => undefined);
}

export async function cleanupTracked(
  context: BrowserContext,
  request: APIRequestContext,
): Promise<void> {
  const items = takeTracked(context);
  if (items.length === 0) return;
  const token = await sharedUserToken(context);
  if (!token) return;
  const headers = { Authorization: `Bearer ${token}` };
  const ids = (kind: CreatedKind) =>
    items.filter((item) => item.kind === kind).map((item) => item.id);

  const bulkDelete = (transactionIds: number[]) =>
    request
      .delete(`${API_URL}/transactions/bulk`, { headers, data: transactionIds })
      .catch(() => undefined);
  const tracked = ids('transaction');
  if (tracked.length > 0) await bulkDelete(tracked);
  for (const accountId of ids('account')) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const listed = await request
        .get(`${API_URL}/transactions?accountId=${accountId}&size=1000`, { headers })
        .catch(() => null);
      if (!listed?.ok()) break;
      const rows = ((await listed.json()) as { content?: ListedTransaction[] }).content ?? [];
      const own = rows.filter((row) => row.account?.id === accountId);
      if (own.length === 0) break;
      await bulkDelete(own.map((row) => row.id));
    }
  }

  for (const id of ids('rule')) await remove(request, headers, `category-rules/${id}`);
  for (const id of ids('budget')) await remove(request, headers, `budgets/${id}`);
  for (const id of ids('tag')) await remove(request, headers, `tags/${id}`);
  for (const id of ids('category').reverse()) await remove(request, headers, `categories/${id}`);
  for (const id of ids('merchant-rule')) await remove(request, headers, `merchant-rules/${id}`);
  for (const id of ids('merchant')) await remove(request, headers, `merchants/${id}`);
  for (const id of ids('account')) await remove(request, headers, `accounts/${id}`);
}

export async function trackByName(
  page: Page,
  kind: 'account' | 'merchant' | 'tag',
  name: string,
): Promise<void> {
  const token = await sharedUserToken(page.context());
  if (!token) return;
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

export async function trackRuleByKeyword(page: Page, keyword: string): Promise<void> {
  const token = await sharedUserToken(page.context());
  if (!token) return;
  const response = await page.request
    .get(`${API_URL}/category-rules`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => null);
  if (!response?.ok()) return;
  const rules = (await response.json()) as { id: number; keywords: string[] }[];
  for (const rule of rules.filter((r) => r.keywords.includes(keyword)))
    track(page, 'rule', rule.id);
}

export async function trackMerchantRuleByKeyword(page: Page, keyword: string): Promise<void> {
  const token = await sharedUserToken(page.context());
  if (!token) return;
  const response = await page.request
    .get(`${API_URL}/merchant-rules`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => null);
  if (!response?.ok()) return;
  const rules = (await response.json()) as { id: number; keywords: string[] }[];
  for (const rule of rules.filter((r) => r.keywords.includes(keyword)))
    track(page, 'merchant-rule', rule.id);
}
