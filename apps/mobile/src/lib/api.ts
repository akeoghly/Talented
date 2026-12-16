/**
 * API client. Set EXPO_PUBLIC_API_URL to the API's address; on an Android
 * emulator use http://10.0.2.2:4000, on a phone your computer's LAN address.
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

import { storage } from './storage';

/**
 * Sessions: a 15-minute access token kept only in memory, and a refresh token in
 * the Keychain / Keystore that works once. When the API answers 401 the client
 * refreshes once (one refresh at a time, however many requests failed) and retries.
 */
const REFRESH = 'talented.refresh';
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSignedOut: (() => void) | null = null;

export interface TokenPair { accessToken: string; refreshToken: string; expiresIn: number }

export async function saveSession(pair: TokenPair) {
  accessToken = pair.accessToken;
  await storage.set(REFRESH, pair.refreshToken);
}

export async function clearSession() {
  accessToken = null;
  await storage.remove(REFRESH);
}

export async function hasSession() {
  return Boolean(accessToken || (await storage.get(REFRESH)));
}

/** Called when the session can't be renewed, so the app can show sign-in. */
export const setOnSignedOut = (fn: (() => void) | null) => { onSignedOut = fn; };

function refreshOnce(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await storage.get(REFRESH);
      if (!refreshToken) return false;
      const res = await fetch(API_URL + '/auth/refresh', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }),
      });
      if (res.status === 401) {
        await clearSession();
        onSignedOut?.();
        return false;
      }
      if (!res.ok) return false;
      await saveSession(await res.json());
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, retried = false): Promise<T> {
  if (!accessToken && !retried && !path.startsWith('/auth/') && (await storage.get(REFRESH))) await refreshOnce();
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', 'Can’t reach Talented. Check your connection and try again.');
  }
  if (res.status === 401 && !retried && !path.startsWith('/auth/') && (await refreshOnce())) return api<T>(path, init, true);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Something went wrong.');
  return data as T;
}
