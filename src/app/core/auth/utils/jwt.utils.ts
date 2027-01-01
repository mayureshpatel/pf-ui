import { JwtPayload, User } from '@models/auth.model';

export function decodeToken(token: string): JwtPayload | null {
  try {
    const parts: string[] = token.split('.');
    if (parts.length !== 3) {
      return null;
    }

    const payload: string = parts[1];
    const decoded: string = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes: Uint8Array = Uint8Array.from(decoded, (char: string) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as JwtPayload;
  } catch (error) {
    console.error('Failed to decode JWT token:', error);
    return null;
  }
}

export function isTokenExpired(payload: JwtPayload): boolean {
  const now: number = Math.floor(Date.now() / 1000);
  return !payload.exp || payload.exp <= now;
}

export function getUserFromToken(token: string | null): User | null {
  if (!token) {
    return null;
  }

  const payload: JwtPayload | null = decodeToken(token);
  if (!payload || isTokenExpired(payload)) {
    return null;
  }

  return {
    id: payload.userId,
    username: payload.sub,
    email: payload.email,
  };
}

export function getTokenExpiryMs(token: string): number | null {
  const payload: JwtPayload | null = decodeToken(token);
  return payload?.exp ? payload.exp * 1000 : null;
}
