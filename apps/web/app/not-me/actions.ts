'use server';

import { redirect } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { forVisitor } from '@/lib/upstream';

/** "This wasn't me" (SECURITY.md §4.1): ends every session on the account the code email went to. */
export async function endAllSessions(form: FormData) {
  const token = String(form.get('t') ?? '');
  let result = 'error';
  try {
    const res = await fetch(`${API_URL}/auth/not-me`, {
      method: 'POST',
      headers: { ...(await forVisitor()), 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    });
    result = res.ok ? 'done' : res.status === 400 ? 'expired' : 'error';
  } catch {
    result = 'error';
  }
  redirect(`/not-me?result=${result}`);
}
