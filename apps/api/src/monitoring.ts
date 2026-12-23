import * as Sentry from '@sentry/node';
import { SENTRY_DATA_COLLECTION, scrubBreadcrumb, scrubEvent, withoutDroppedIntegrations, scrubText } from '@talented/core';
import type { Config } from './config';
import type { Db } from './db';
import { withoutValues } from './http';
import { DAY, HOUR, hit } from './ratelimit';

/**
 * Monitoring (B11). Server errors (5xx) and unusual spikes are reported to Sentry
 * when SENTRY_DSN is set, and always written to the log. Sentry's alert rules send
 * them to the phone app; UptimeRobot watches /health separately (RUNBOOK).
 *
 * Nothing personal leaves the server: data collection is off (no IP addresses,
 * cookies, bodies or local variables), and every event passes through scrubEvent.
 */
export interface Monitor {
  /** An unexpected failure: a 5xx, or a background job that threw. */
  error(err: unknown, where: string): void;
  /** Something a person should look at soon. */
  alert(message: string, detail?: Record<string, string | number>): void;
  /** Waits for queued reports to be sent, before a short-lived process exits. */
  flush(): Promise<void>;
}

declare module 'fastify' {
  interface FastifyInstance { monitor: Monitor }
}

interface Log { error(obj: object, msg: string): void; warn(obj: object, msg: string): void }

/** `transport` is for tests, to see exactly what would be sent. */
export function createMonitor(config: Config, log: Log, opts: { transport?: Sentry.NodeOptions['transport'] } = {}): Monitor {
  const sentry = config.sentry;
  if (sentry) {
    Sentry.init({
      dsn: sentry.dsn,
      environment: config.appEnv,
      release: sentry.release,
      dataCollection: { ...SENTRY_DATA_COLLECTION, mcp: { inputs: false, outputs: false } },
      tracesSampleRate: 0,
      maxBreadcrumbs: 30,
      integrations: withoutDroppedIntegrations,
      ...(opts.transport ? { transport: opts.transport } : {}),
      beforeSend: (event) => scrubEvent(event),
      beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    });
  }
  return {
    error(raw, where) {
      const err = withoutValues(raw);
      log.error({ err, where }, 'unexpected error');
      if (sentry) Sentry.captureException(err, { tags: { where: scrubText(where) } });
    },
    alert(message, detail = {}) {
      log.warn({ alert: true, ...detail }, message);
      if (sentry) Sentry.captureMessage(message, { level: 'warning', tags: { alert: 'spike' }, extra: detail });
    },
    async flush() {
      if (sentry) await Sentry.flush(3000);
    },
  };
}

/** A Monitor that only writes to the log: tests, and servers without Sentry. */
export const logMonitor = (log: Log): Monitor => ({
  error: (err, where) => log.error({ err: withoutValues(err), where }, 'unexpected error'),
  alert: (message, detail = {}) => log.warn({ alert: true, ...detail }, message),
  flush: async () => {},
});

/** For scripts without a Fastify logger. */
export const consoleLog: Log = {
  error: (obj, msg) => console.error(msg, obj),
  warn: (obj, msg) => console.warn(msg, obj),
};

/**
 * Counts that would point to an attack or a scam wave, hourly unless `window` says
 * otherwise. Each alerts once, the first time the count passes its threshold. Numbers are set well
 * above launch traffic; RUNBOOK says how to tune them.
 */
export const SPIKES = {
  /** Resend's free plan stops at 100 emails a day, and nobody can sign in after that (docs/LOAD.md). */
  code_emails: { max: 70, window: DAY, message: 'Over 70 sign-in emails today: the free email plan stops at 100' },
  code_requests: { max: 300, message: 'Sign-in code requests are unusually high' },
  failed_codes: { max: 60, message: 'Many wrong sign-in codes in the last hour' },
  held_messages: { max: 25, message: 'Many messages held for review in the last hour' },
  reports: { max: 15, message: 'Many reports in the last hour' },
  admin_failures: { max: 5, message: 'Failed admin sign-ins in the last hour' },
} satisfies Record<string, { max: number; window?: number; message: string }>;
export type SpikeKind = keyof typeof SPIKES;

export async function countSpike(db: Db, monitor: Monitor, kind: SpikeKind) {
  const { max, message, window = HOUR }: { max: number; window?: number; message: string } = SPIKES[kind];
  const r = await hit(db, `spike:${kind}`, max, window);
  if (r.count === max + 1) monitor.alert(message, { kind, threshold: max, windowMinutes: window / 60_000 });
}
