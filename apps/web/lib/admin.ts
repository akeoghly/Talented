import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { API_URL } from './api';

/**
 * Admin page plumbing (B7). The admin token lives only in an HttpOnly,
 * SameSite=Strict cookie scoped to /admin and is used by this server to call the
 * API; browser scripts never see it.
 */

export const ADMIN_COOKIE = 'talented_admin';
export const ENROL_COOKIE = 'talented_admin_enrol';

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
  const token = await adminToken();
  if (!token) redirect('/admin/sign-in');
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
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
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data: data as T } : { ok: false, message: data?.message ?? 'Something went wrong.' };
}

export const cookieOptions = (maxAgeSec: number) => ({
  httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/admin', maxAge: maxAgeSec,
});
