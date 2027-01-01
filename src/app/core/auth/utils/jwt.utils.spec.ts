import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeToken, getTokenExpiryMs, getUserFromToken } from './jwt.utils';

const NOW = new Date('2027-01-01T12:00:00Z');
const NOW_SECONDS = NOW.getTime() / 1000;

function encode(value: string): string {
  const bytes = String.fromCharCode(...new TextEncoder().encode(value));
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function madeUpToken(claims: object): string {
  return `header.${encode(JSON.stringify(claims))}.signature`;
}

describe('jwt utils', () => {
  const claims = { sub: 'sam', userId: 7, email: 'sam@example.test', exp: NOW_SECONDS + 60 };

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reads the user from a valid token', () => {
    expect(getUserFromToken(madeUpToken(claims))).toEqual({
      id: 7,
      username: 'sam',
      email: 'sam@example.test',
    });
  });

  it('reads accented letters, other scripts and URL-safe characters', () => {
    for (const sub of ['Zoë Muñoz', 'मयूर', 'a??>>~~ÿ']) {
      expect(getUserFromToken(madeUpToken({ ...claims, sub }))?.username).toBe(sub);
    }
  });

  it('has no user without a token', () => {
    expect(getUserFromToken(null)).toBeNull();
    expect(getUserFromToken('')).toBeNull();
  });

  it('rejects a token with the wrong number of parts', () => {
    const payload = encode(JSON.stringify(claims));
    expect(decodeToken(payload)).toBeNull();
    expect(decodeToken(`header.${payload}`)).toBeNull();
    expect(decodeToken(`header.${payload}.signature.extra`)).toBeNull();
  });

  it('rejects a payload that is not encoded or not JSON', () => {
    expect(getUserFromToken('header.***.signature')).toBeNull();
    expect(getUserFromToken(`header.${encode('not json')}.signature`)).toBeNull();
    expect(getTokenExpiryMs(`header.${encode('not json')}.signature`)).toBeNull();
  });

  it('treats a token as expired from the second it expires', () => {
    expect(getUserFromToken(madeUpToken({ ...claims, exp: NOW_SECONDS - 1 }))).toBeNull();
    expect(getUserFromToken(madeUpToken({ ...claims, exp: NOW_SECONDS }))).toBeNull();
    expect(getUserFromToken(madeUpToken({ ...claims, exp: NOW_SECONDS + 1 }))).not.toBeNull();
  });

  it('treats a token without an expiry as expired', () => {
    const token = madeUpToken({ ...claims, exp: undefined });
    expect(getUserFromToken(token)).toBeNull();
    expect(getTokenExpiryMs(token)).toBeNull();
  });

  it('gives the expiry in milliseconds', () => {
    expect(getTokenExpiryMs(madeUpToken(claims))).toBe(NOW.getTime() + 60_000);
  });
});
