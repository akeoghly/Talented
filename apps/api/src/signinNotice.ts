import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

/**
 * What the sign-in code email tells the inbox owner (SECURITY.md §4.1, ROADMAP B3):
 * the device and approximate place that asked for the code, and a "This wasn't me"
 * link that ends every session on the account.
 */

/** How long a "This wasn't me" link works. */
export const NOT_ME_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TAG_BYTES = 16;

/** A short, readable name for the device from its User-Agent. It's what the request claims, so it's only shown, never trusted. */
export function describeDevice(ua: string | undefined): string | null {
  if (!ua) return null;
  const s = ua.slice(0, 400);
  // Our own native apps: React Native's networking stacks.
  if (/CFNetwork|Darwin\//.test(s) && !/Mozilla/.test(s)) return 'the talented app on an iPhone or iPad';
  if (/^okhttp\//i.test(s)) return 'the talented app on Android';
  const os = /iPhone/.test(s) ? 'iPhone'
    : /iPad/.test(s) ? 'iPad'
    : /Android/.test(s) ? 'Android'
    : /Windows NT/.test(s) ? 'Windows'
    : /Mac OS X|Macintosh/.test(s) ? 'Mac'
    : /CrOS/.test(s) ? 'Chromebook'
    : /Linux/.test(s) ? 'Linux'
    : null;
  const browser = /Edg\//.test(s) ? 'Edge'
    : /OPR\/|Opera/.test(s) ? 'Opera'
    : /SamsungBrowser/.test(s) ? 'Samsung Internet'
    : /Firefox\/|FxiOS/.test(s) ? 'Firefox'
    : /Chrome\/|CriOS/.test(s) ? 'Chrome'
    : /Safari\//.test(s) ? 'Safari'
    : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os;
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

/**
 * Approximate place from Cloudflare's visitor location headers. Only call this for a
 * request that came through our Cloudflare edge (app.ts checks the edge secret);
 * anything else could send these headers itself.
 */
export function edgeLocation(headers: IncomingHttpHeaders): string | null {
  const one = (name: string) => {
    const v = headers[name];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    // Short, plain text only: it goes into an email.
    return s && s.length <= 60 && /^[\p{L}\p{M} .'’-]+$/u.test(s) ? s : undefined;
  };
  const cc = one('cf-ipcountry')?.toUpperCase();
  let country: string | undefined;
  if (cc && /^[A-Z]{2}$/.test(cc) && cc !== 'XX' && cc !== 'T1') {
    try { country = regionNames.of(cc); } catch { country = undefined; }
  }
  const city = one('cf-ipcity');
  if (city && country && city !== country) return `${city}, ${country}`;
  return country ?? null;
}

function key(pepper: Uint8Array) {
  return Buffer.from(hkdfSync('sha256', pepper, Buffer.alloc(0), 'talented-not-me-v1', 32));
}

/** Sealed (AES-256-GCM), so the link carries no readable email address and can't be forged. */
export function notMeToken(pepper: Uint8Array, email: string, now = Date.now()): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(pepper), iv, { authTagLength: TAG_BYTES });
  const body = Buffer.concat([c.update(JSON.stringify({ e: email, x: now + NOT_ME_TTL_MS }), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

/** The email the link was sent to, or null if the link is forged, damaged or expired. */
export function openNotMeToken(pepper: Uint8Array, token: string, now = Date.now()): string | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 12 + TAG_BYTES + 2 || raw.length > 600) return null;
    const d = createDecipheriv('aes-256-gcm', key(pepper), raw.subarray(0, 12), { authTagLength: TAG_BYTES });
    d.setAuthTag(raw.subarray(12, 12 + TAG_BYTES));
    const out = JSON.parse(Buffer.concat([d.update(raw.subarray(12 + TAG_BYTES)), d.final()]).toString('utf8')) as { e?: unknown; x?: unknown };
    if (typeof out.e !== 'string' || typeof out.x !== 'number' || out.x < now) return null;
    return out.e;
  } catch {
    return null;
  }
}
