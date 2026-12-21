'use server';

import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { ADMIN_COOKIE, ENROL_COOKIE, adminApi, adminAuth, cookieOptions } from '@/lib/admin';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const back = (q: Record<string, string>) => `/admin/sign-in?${new URLSearchParams(q)}`;

export async function requestCode(form: FormData) {
  const email = str(form, 'email').toLowerCase();
  const r = await adminAuth('/admin/auth/code', { email });
  redirect(back(r.ok ? { step: 'code', email } : { error: r.message }));
}

export async function verify(form: FormData) {
  const email = str(form, 'email').toLowerCase();
  const r = await adminAuth<{ token?: string; expiresIn?: number; enrol?: { token: string; secret: string; uri: string } }>(
    '/admin/auth/verify', { email, code: str(form, 'code'), totp: str(form, 'totp') || undefined });
  if (!r.ok) redirect(back({ step: 'code', email, error: r.message }));
  const jar = await cookies();
  if (r.data.enrol) {
    // Held only for the 10-minute set-up, in an HttpOnly cookie, to draw the QR code.
    jar.set(ENROL_COOKIE, JSON.stringify({ email, ...r.data.enrol }), cookieOptions(600));
    redirect('/admin/enrol');
  }
  jar.set(ADMIN_COOKIE, r.data.token!, cookieOptions(r.data.expiresIn!));
  redirect('/admin');
}

export async function enrol(form: FormData) {
  const jar = await cookies();
  const pending = JSON.parse(jar.get(ENROL_COOKIE)?.value ?? '{}') as { email?: string; token?: string };
  if (!pending.email || !pending.token) redirect(back({ error: 'Set-up expired. Sign in again.' }));
  const r = await adminAuth<{ token: string; expiresIn: number }>('/admin/auth/enrol', { email: pending.email, token: pending.token, totp: str(form, 'totp') });
  if (!r.ok) redirect(`/admin/enrol?error=${encodeURIComponent(r.message)}`);
  jar.delete({ name: ENROL_COOKIE, path: '/admin' });
  jar.set(ADMIN_COOKIE, r.data.token, cookieOptions(r.data.expiresIn));
  redirect('/admin');
}

export async function signOut() {
  await adminApi('/admin/auth/sign-out', { method: 'POST' }).catch(() => undefined);
  (await cookies()).delete({ name: ADMIN_COOKIE, path: '/admin' });
  redirect('/admin/sign-in');
}

/** One action for every moderation button: the form says what to call. */
const ACTIONS: Record<string, (id: string, note: string) => [string, object | undefined]> = {
  'org.acra': (id) => [`/admin/orgs/${id}/acra-check`, undefined],
  'org.verify': (id, note) => [`/admin/orgs/${id}/verify`, { note: note || undefined }],
  'org.reject': (id, note) => [`/admin/orgs/${id}/reject`, { note }],
  'org.suspend': (id, note) => [`/admin/orgs/${id}/suspend`, { note }],
  'org.unsuspend': (id) => [`/admin/orgs/${id}/unsuspend`, undefined],
  'user.suspend': (id, note) => [`/admin/users/${id}/suspend`, { note }],
  'report.actioned': (id, note) => [`/admin/reports/${id}/resolve`, { status: 'actioned', resolution: note }],
  'report.dismissed': (id, note) => [`/admin/reports/${id}/resolve`, { status: 'dismissed', resolution: note }],
  'message.release': (id) => [`/admin/messages/${id}/release`, undefined],
  'message.deny': (id) => [`/admin/messages/${id}/deny`, undefined],
};

export async function act(form: FormData) {
  const action = str(form, 'action');
  const id = str(form, 'id');
  const tab = /^(orgs|reports|held|audit)$/.test(str(form, 'tab')) ? str(form, 'tab') : 'orgs';
  const status = str(form, 'status');
  const where = `/admin?tab=${tab}${/^[a-z]{1,20}$/.test(status) ? `&status=${status}` : ''}`;
  // Own keys only, so input like "constructor" can't reach inherited functions.
  const make = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined;
  if (!make || !/^[A-Za-z0-9_]{1,60}$/.test(id)) redirect(`${where}&error=${encodeURIComponent('Unknown action')}`);
  const [path, body] = make(id, str(form, 'note'));
  let error = '';
  try {
    await adminApi(path, { method: 'POST', body: body ?? {} });
  } catch (e) {
    unstable_rethrow(e); // let the sign-in redirect through
    error = (e as Error).message;
  }
  revalidatePath('/admin');
  redirect(`${where}${error ? `&error=${encodeURIComponent(error)}` : `&done=${encodeURIComponent(action)}`}`);
}
