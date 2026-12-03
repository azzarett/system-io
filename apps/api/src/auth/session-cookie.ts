import type { CookieOptions, Request } from 'express';
import { readConfig } from '../config';

export const sessionCookieName = 'session';

export function sessionCookieOptions(): CookieOptions {
  const { mode, origin } = readConfig();
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: mode === 'production' || origin.startsWith('https://'),
    path: '/api',
  };
}

export function readSessionToken(request: Request): string | undefined {
  for (const cookie of request.headers.cookie?.split(';') ?? []) {
    const [name, token, extra] = cookie.trim().split('=');
    if (
      name === sessionCookieName &&
      token &&
      extra === undefined &&
      /^[A-Za-z0-9_-]{43}$/.test(token)
    ) {
      return token;
    }
  }
}
