import type { FastifyBaseLogger } from 'fastify';
import { inArray } from 'drizzle-orm';
import type { Config } from './config';
import type { Db } from './db';
import { notifications, pushTokens } from './db/schema';
import { newId } from './ids';

export interface Notice {
  title: string;
  body: string;
  /** In-app route, e.g. /thread/t_123 */
  link?: string;
}

export interface Services {
  notify(userIds: string[], notice: Notice): Promise<void>;
  sendCode(email: string, code: string): Promise<void>;
}

/** Stores an in-app notification and sends a push through Expo's push service when enabled. */
export function createServices(db: Db, config: Config, log: FastifyBaseLogger): Services {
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
      if (!res.ok) log.warn({ status: res.status }, 'push send failed');
    },
    async sendCode(email, code) {
      if (!config.postmarkToken) {
        log.info({ email, code }, 'sign-in code (email sending is not configured)');
        return;
      }
      const res = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-Postmark-Server-Token': config.postmarkToken },
        body: JSON.stringify({
          From: config.mailFrom,
          To: email,
          Subject: `${code} is your Talented code`,
          TextBody: `Your sign-in code is ${code}. It expires in 10 minutes. If you didn’t ask for it, you can ignore this email.`,
        }),
      });
      if (!res.ok) throw new Error(`email send failed: ${res.status}`);
    },
  };
}
