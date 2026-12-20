import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'vertexlearn_refresh';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

function refreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: REFRESH_COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function setRefreshCookie(response: Response, token: string): void {
  response.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions());
}

export function clearRefreshCookie(response: Response): void {
  const options = refreshCookieOptions();
  delete options.maxAge;
  response.clearCookie(REFRESH_COOKIE_NAME, options);
}

export function readRefreshCookie(request: Request): string | null {
  const header = request.headers.cookie;
  if (!header) return null;

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;

    const name = part.slice(0, separator).trim();
    if (name !== REFRESH_COOKIE_NAME) continue;

    const value = part.slice(separator + 1).trim();
    return value.length > 0 ? value : null;
  }

  return null;
}

export function refreshExpiryDate(): Date {
  const date = new Date();
  date.setDate(date.getDate() + env.REFRESH_TOKEN_TTL_DAYS);
  return date;
}

export function isTrustedCookieRequest(request: Request): boolean {
  const origin = request.get('origin');
  return origin === undefined || env.CORS_ORIGINS.includes(origin);
}
