import type { FastifyBaseLogger } from 'fastify';
import { inArray } from 'drizzle-orm';
import type { Config } from './config';
import type { Db } from './db';
import { notifications, pushTokens } from './db/schema';
import { withoutValues } from './http';
import { newId } from './ids';
import { dataGovAcraLookup, type AcraLookup } from './acra';

export interface Notice {
  title: string;
  body: string;
  /** In-app route, e.g. /thread/t_123 */
  link?: string;
}

/** Shown in the sign-in code email (SECURITY.md §4.1). */
export interface CodeRequestInfo {
  /** e.g. "Safari on iPhone"; what the request claimed. */
  device: string | null;
  /** e.g. "Singapore, Singapore"; only from our own edge, otherwise null. */
  location: string | null;
  /** Ends every session on the account. */
  notMeUrl: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** HTML that's already safe: the output of html`` below. */
class SafeHtml {
  constructor(readonly value: string) {}
  toString() { return this.value; }
}

/** Builds HTML with every interpolated value escaped, unless it's SafeHtml from another html`` call. */
function html(strings: TemplateStringsArray, ...values: Array<string | SafeHtml>): SafeHtml {
  let out = strings[0]!;
  values.forEach((v, i) => { out += (v instanceof SafeHtml ? v.value : escapeHtml(v)) + strings[i + 1]!; });
  return new SafeHtml(out);
}

/** Plain HTML that every mail client shows the same; the text part says the same thing. */
export function codeEmailHtml(code: string, info?: CodeRequestInfo): string {
  const from = info ? [info.device, info.location].filter(Boolean).join(', near ') : '';
  const where = from ? html`<p style="margin:0 0 16px">Requested from ${from}.</p>` : html``;
  const notMe = info
    ? html`<p style="margin:0 0 16px">Didn’t ask for this? <a href="${info.notMeUrl}" style="color:#6236E8">This wasn’t me</a> signs you out everywhere.</p>`
    : html``;
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Your talented code</title></head>
<body style="margin:0;padding:24px;background:#F6F4FB;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1C1530">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="margin:0 0 8px;font-size:15px">Your talented sign-in code is</p>
<p style="margin:0 0 20px;font-size:32px;font-weight:700;letter-spacing:6px">${code}</p>
<p style="margin:0 0 16px">It expires in 10 minutes.</p>${where}
<p style="margin:0 0 16px">talented will never ask you for this code by phone, message or email.</p>${notMe}
<p style="margin:24px 0 0;font-size:12px;color:#6B6480">talented, a product of Maak · talented.sg</p>
</div></body></html>`.value;
}

export interface Services {
  notify(userIds: string[], notice: Notice): Promise<void>;
  sendCode(email: string, code: string, info?: CodeRequestInfo): Promise<void>;
  /** Too many wrong codes: tell the inbox owner that sign-in is paused. */
  sendLockout(email: string): Promise<void>;
  /** Admin page sign-in code. */
  sendAdminCode?(email: string, code: string): Promise<void>;
  /** Looks a UEN up in ACRA's data (acra.ts). */
  acraLookup?: AcraLookup;
}

/** Stores an in-app notification and sends a push through Expo's push service when enabled. */
export function createServices(db: Db, config: Config, log: FastifyBaseLogger): Services {
  async function sendEmail(to: string, subject: string, text: string, devOnly?: { code: string }, html?: string) {
    if (config.email.provider === 'log') {
      // Local and test only: loadConfig refuses to start staging or production without an email key.
      log.info({ to, subject, ...(devOnly ?? {}) }, 'email (not sent: no email provider configured locally)');
      return;
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.email.apiKey}` },
      body: JSON.stringify({ from: config.email.from, to: [to], subject, text, ...(html ? { html } : {}) }),
    });
    if (!res.ok) throw new Error(`email send failed: ${res.status}`);
  }

  return {
    async notify(userIds, notice) {
      const ids = [...new Set(userIds)];
      if (!ids.length) return;
      await db.insert(notifications).values(ids.map((userId) => ({ id: newId('n'), userId, ...notice, link: notice.link ?? null })));
      if (!config.pushEnabled) return;
      const tokens = await db.select().from(pushTokens).where(inArray(pushTokens.userId, ids));
      if (!tokens.length) return;
      // Expo takes 100 at a time. The in-app notification is saved by now, so a push that
      // fails or is slow is logged and never fails the request that caused it.
      for (let i = 0; i < tokens.length; i += 100) {
        const batch = tokens.slice(i, i + 100);
        try {
          const res = await fetch('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: AbortSignal.timeout(5000),
            body: JSON.stringify(batch.map((t) => ({ to: t.token, title: notice.title, body: notice.body, data: { link: notice.link } }))),
          });
          if (!res.ok) { log.warn({ status: res.status }, 'push send failed'); continue; }
          // Tokens Expo reports as no longer registered are deleted at once (F18).
          const tickets = ((await res.json().catch(() => ({}))) as { data?: Array<{ status: string; details?: { error?: string } }> }).data ?? [];
          const dead = batch.filter((_t, j) => tickets[j]?.details?.error === 'DeviceNotRegistered').map((t) => t.token);
          if (dead.length) await db.delete(pushTokens).where(inArray(pushTokens.token, dead));
        } catch (err) {
          log.warn({ err: withoutValues(err) }, 'push send failed');
        }
      }
    },
    async sendCode(email, code, info) {
      const where = info && (info.device || info.location) ? `Requested from ${[info.device, info.location].filter(Boolean).join(', near ')}.` : null;
      await sendEmail(email, `${code} is your talented code`, [
        `Your sign-in code is ${code}. It expires in 10 minutes.`,
        ...(where ? ['', where] : []),
        '',
        'talented will never ask you for this code by phone, message or email.',
        ...(info ? ['', `Didn’t ask for this? Nobody can sign in without the code. To sign out everywhere, open: ${info.notMeUrl}`] : []),
      ].join('\n'), { code }, codeEmailHtml(code, info));
    },
    async sendAdminCode(email, code) {
      await sendEmail(email, `${code} is your talented admin code`, [
        `Your admin sign-in code is ${code}. It expires in 10 minutes. You also need your authenticator app.`,
        '',
        'If you didn’t try to sign in to the talented admin page, someone has your email address and may be trying: tell security@talented.sg.',
      ].join('\n'), { code });
    },
    acraLookup: dataGovAcraLookup(config.acraResourceIds),
    async sendLockout(email) {
      await sendEmail(email, 'Sign-in paused on your talented account', [
        'Someone entered too many wrong sign-in codes for this email, so we’ve paused sign-in for an hour.',
        '',
        'If that was you, wait an hour and ask for a new code. If it wasn’t, your account is still safe: nobody can sign in without a code sent to this inbox.',
      ].join('\n'));
    },
  };
}
