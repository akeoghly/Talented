import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { API_URL } from './api';
import { forVisitor } from './upstream';

/**
 * Admin page plumbing (B7). The admin token lives only in an HttpOnly,
 * SameSite=Strict cookie scoped to /admin and is used by this server to call the
 * API; browser scripts never see it.
 */

/**
 * Browsers accept a __Secure- cookie only over HTTPS, so nobody on a plain connection can
 * plant one (ASVS 3.3.1). Clear one by setting it empty with cookieOptions(0): Next's
 * delete() leaves out Secure, and the browser would keep the cookie.
 */
const named = (name: string) => (process.env.NODE_ENV === 'production' ? `__Secure-${name}` : name);
export const ADMIN_COOKIE = named('talented_admin');
export const ENROL_COOKIE = named('talented_admin_enrol');
export const FLASH_COOKIE = named('talented_admin_message');

/** The message an action left for the page it sent you to, if the address says there is one. */
export async function flashMessage(flag: string | undefined): Promise<string | null> {
  return flag ? (await cookies()).get(FLASH_COOKIE)?.value ?? 'That didn’t work. Try again.' : null;
}

/** In production the admin page answers only on its own host (admin.talented.sg). */
export async function assertAdminHost() {
  const want = process.env.ADMIN_HOST;
  if (!want) return;
  const host = (await headers()).get('host')?.split(':')[0];
  if (host !== want) notFound();
}

export async function adminToken(): Promise<string | undefined> {
  return (await cookies()).get(ADMIN_COOKIE)?.value;
}

export class AdminApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Calls the admin API with the session cookie's token. Signs out on 401. */
export async function adminApi<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  await assertAdminHost();
  const token = await adminToken();
  if (!token) redirect('/admin/sign-in');
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(await forVisitor()), authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 401) redirect('/admin/sign-in?expired=1');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AdminApiError(res.status, data?.message ?? 'Something went wrong.');
  return data as T;
}

/** Unauthenticated admin sign-in calls. */
export async function adminAuth<T>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  // Server actions can be posted to any page, so the host is checked here and not only in the layout.
  await assertAdminHost();
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { ...(await forVisitor()), 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data: data as T } : { ok: false, message: data?.message ?? 'Something went wrong.' };
}

export const cookieOptions = (maxAgeSec: number) => ({
  httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/admin', maxAge: maxAgeSec,
});

/** The half-finished authenticator set-up. A cookie someone has edited reads as no set-up at all. */
export function readEnrolCookie(value: string | undefined): { email?: string; token?: string; secret?: string; uri?: string } {
  try {
    const v: unknown = JSON.parse(value ?? '{}');
    return v && typeof v === 'object' ? (Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string')) as Record<string, string>) : {};
  } catch {
    return {};
  }
}
