const AUTH_PAGES: readonly string[] = ['/login', '/register'];

export function getSafeReturnUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  if (value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(value, 'http://pf.invalid');
  } catch {
    return null;
  }
  if (parsed.origin !== 'http://pf.invalid') {
    return null;
  }
  const path: string = parsed.pathname.toLowerCase().replace(/\/+$/, '');
  return AUTH_PAGES.includes(path) ? null : value;
}
