import { APIResponse, BrowserContext } from '@playwright/test';

export const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:8080/api/v1';

const REFRESH_COOKIE = 'pf_refresh';
const RATE_LIMIT_WINDOW_MS = 70_000;
const RATE_LIMIT_RETRY_STEP_MS = 5_000;
const EXPIRY_MARGIN_MS = 60_000;
const UNKNOWN_EXPIRY_LIFETIME_MS = 60_000;

interface CachedToken {
  refreshCookie: string;
  token: string;
  usableUntil: number;
}

const tokens = new WeakMap<BrowserContext, CachedToken>();

export class RateLimitedError extends Error {
  constructor(what: string) {
    super(
      `${what}: the backend still answered 429 "Too many authentication attempts" after ` +
        `${RATE_LIMIT_WINDOW_MS / 1000}s of retries. Every e2e worker shares one per-IP budget of ` +
        '10 authenticate, 5 register and 60 refresh calls a minute; see e2e/README.md, or rerun ' +
        'with --workers=1.',
    );
    this.name = 'RateLimitedError';
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function rateLimitDeadline(): number {
  return Date.now() + RATE_LIMIT_WINDOW_MS;
}

export async function waitOutRateLimit(deadline: number, what: string): Promise<void> {
  if (Date.now() >= deadline) throw new RateLimitedError(what);
  await sleep(RATE_LIMIT_RETRY_STEP_MS);
}

export async function retryingRateLimit(
  what: string,
  call: () => Promise<APIResponse>,
): Promise<APIResponse> {
  const deadline = rateLimitDeadline();
  for (;;) {
    const response = await call();
    if (response.status() !== 429) return response;
    await waitOutRateLimit(deadline, what);
  }
}

async function currentRefreshCookie(context: BrowserContext): Promise<string> {
  const cookies = await context.cookies();
  return cookies.find((cookie) => cookie.name === REFRESH_COOKIE)?.value ?? '';
}

function usableUntil(token: string): number {
  const payload = token.split('.')[1];
  if (!payload) return Date.now() + UNKNOWN_EXPIRY_LIFETIME_MS;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
    };
    if (typeof exp !== 'number') return Date.now() + UNKNOWN_EXPIRY_LIFETIME_MS;
    return exp * 1000 - EXPIRY_MARGIN_MS;
  } catch {
    return Date.now() + UNKNOWN_EXPIRY_LIFETIME_MS;
  }
}

export async function accessToken(context: BrowserContext): Promise<string> {
  const cached = tokens.get(context);
  if (
    cached &&
    Date.now() < cached.usableUntil &&
    cached.refreshCookie === (await currentRefreshCookie(context))
  ) {
    return cached.token;
  }

  const response = await retryingRateLimit('Getting an e2e access token', () =>
    context.request.post(`${API_URL}/auth/refresh`),
  );
  if (!response.ok()) {
    tokens.delete(context);
    throw new Error(
      `Could not get an access token from the session cookie: ${response.status()} ${await response.text()}`,
    );
  }
  const { token } = (await response.json()) as { token: string };
  tokens.set(context, {
    refreshCookie: await currentRefreshCookie(context),
    token,
    usableUntil: usableUntil(token),
  });
  return token;
}

export function forgetAccessToken(context: BrowserContext): void {
  tokens.delete(context);
}
