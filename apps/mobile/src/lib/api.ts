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

import { Platform } from 'react-native';
import { storage } from './storage';

/**
 * Sessions: a 15-minute access token kept only in memory, and a refresh token that
 * works once. When the API answers 401 the client refreshes once (one refresh at a
 * time, however many requests failed) and retries.
 *
 * Phones keep the refresh token in the Keychain / Keystore. In a browser it never
 * reaches JavaScript (SECURITY.md F6): the API keeps it in an HttpOnly cookie for
 * /auth/refresh, and all this side stores is a "signed in here" marker.
 */
const REFRESH = 'talented.refresh';
const WEB_MARKER = 'talented.web-session';
const isWeb = Platform.OS === 'web';
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSignedOut: (() => void) | null = null;

export interface TokenPair { accessToken: string; refreshToken?: string; expiresIn: number }

export async function saveSession(pair: TokenPair) {
  accessToken = pair.accessToken;
  if (isWeb) await storage.set(WEB_MARKER, '1');
  else if (pair.refreshToken) await storage.set(REFRESH, pair.refreshToken);
}

export async function clearSession() {
  accessToken = null;
  await storage.remove(isWeb ? WEB_MARKER : REFRESH);
}

async function canRefresh() {
  return Boolean(await storage.get(isWeb ? WEB_MARKER : REFRESH));
}

export async function hasSession() {
  if (isWeb) await storage.remove(REFRESH); // tokens kept in localStorage before F6
  return Boolean(accessToken || (await canRefresh()));
}

/** Called when the session can't be renewed, so the app can show sign-in. */
export const setOnSignedOut = (fn: (() => void) | null) => { onSignedOut = fn; };

/** Browser requests say they're the web app, and send cookies only to /auth (sign-in, refresh, sign-out). */
function webInit(path: string): RequestInit {
  return isWeb ? { credentials: path.startsWith('/auth/') ? 'include' : 'omit' } : {};
}
const webHeaders: Record<string, string> = isWeb ? { 'x-talented-client': 'web' } : {};

async function refreshRequest(): Promise<Response | null> {
  if (isWeb) {
    return fetch(API_URL + '/auth/refresh', { method: 'POST', headers: webHeaders, ...webInit('/auth/refresh') });
  }
  const refreshToken = await storage.get(REFRESH);
  if (!refreshToken) return null;
  return fetch(API_URL + '/auth/refresh', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }),
  });
}

/** Tabs share one cookie, so in a browser they take turns refreshing. */
function oneTabAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const locks = isWeb ? (globalThis.navigator as Navigator | undefined)?.locks : undefined;
  return locks ? (locks.request('talented-refresh', fn) as Promise<T>) : fn();
}

function refreshOnce(): Promise<boolean> {
  refreshing ??= oneTabAtATime(async () => {
    try {
      let res = await refreshRequest();
      // Another tab won the race and holds the newer cookie: wait a moment and use it.
      if (res?.status === 409) {
        await new Promise((r) => setTimeout(r, 400));
        res = await refreshRequest();
      }
      if (!res) return false;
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
    }
  }).finally(() => { refreshing = null; });
  return refreshing;
}

/** `raw` sends a file as the body (photo uploads); `body` sends JSON. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; raw?: { data: Blob; type: string } } = {}, retried = false): Promise<T> {
  if (!accessToken && !retried && !path.startsWith('/auth/') && (await canRefresh())) await refreshOnce();
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body || init.raw ? 'POST' : 'GET'),
      ...webInit(path),
      headers: {
        ...webHeaders,
        ...(init.raw ? { 'content-type': init.raw.type } : init.body ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: init.raw ? init.raw.data : init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', 'Can’t reach Talented. Check your connection and try again.');
  }
  if (res.status === 401 && !retried && !path.startsWith('/auth/') && (await refreshOnce())) return api<T>(path, init, true);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Something went wrong.');
  return data as T;
}
