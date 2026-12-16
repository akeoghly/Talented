import { randomBytes, randomUUID } from 'node:crypto';

export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

/** URL-safe, unguessable token for links that need no account. */
export const newToken = () => randomBytes(18).toString('base64url');

export const nowIso = () => new Date().toISOString();

/** Postgres returns "2026-12-16 10:00:00+00"; clients get ISO 8601. */
export const iso = (v: string | null | undefined) => (v ? new Date(v).toISOString() : v ?? null);

export const today = () => new Date().toISOString().slice(0, 10);
