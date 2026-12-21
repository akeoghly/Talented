import type { FastifyBaseLogger } from 'fastify';
import { inArray } from 'drizzle-orm';
import type { Config } from './config';
import type { Db } from './db';
import { notifications, pushTokens } from './db/schema';
import { newId } from './ids';
import { dataGovAcraLookup, type AcraLookup } from './acra';

export interface Notice {
  title: string;
  body: string;
  /** In-app route, e.g. /thread/t_123 */
  link?: string;
}

export interface Services {
  notify(userIds: string[], notice: Notice): Promise<void>;
  sendCode(email: string, code: string): Promise<void>;
  /** Too many wrong codes: tell the inbox owner that sign-in is paused. */
  sendLockout(email: string): Promise<void>;
  /** Admin page sign-in code. */
  sendAdminCode?(email: string, code: string): Promise<void>;
  /** Looks a UEN up in ACRA's data (acra.ts). */
  acraLookup?: AcraLookup;
}

/** Stores an in-app notification and sends a push through Expo's push service when enabled. */
export function createServices(db: Db, config: Config, log: FastifyBaseLogger): Services {
  async function sendEmail(to: string, subject: string, text: string, devOnly?: { code: string }) {
    if (config.email.provider === 'log') {
      // Local and test only: loadConfig refuses to start staging or production without an email key.
      log.info({ to, subject, ...(devOnly ?? {}) }, 'email (not sent: no email provider configured locally)');
      return;
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.email.apiKey}` },
      body: JSON.stringify({ from: config.email.from, to: [to], subject, text }),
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
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(tokens.map((t) => ({ to: t.token, title: notice.title, body: notice.body, data: { link: notice.link } }))),
      });
      if (!res.ok) {
        log.warn({ status: res.status }, 'push send failed');
        return;
      }
      // Tokens Expo reports as no longer registered are deleted at once (F18).
      const tickets = ((await res.json().catch(() => ({}))) as { data?: Array<{ status: string; details?: { error?: string } }> }).data ?? [];
      const dead = tokens.filter((_t, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((t) => t.token);
      if (dead.length) await db.delete(pushTokens).where(inArray(pushTokens.token, dead));
    },
    async sendCode(email, code) {
      await sendEmail(email, `${code} is your talented code`, [
        `Your sign-in code is ${code}. It expires in 10 minutes.`,
        '',
        'talented will never ask you for this code by phone, message or email. If you didn’t ask for it, ignore this email: nobody can sign in without the code.',
      ].join('\n'), { code });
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
