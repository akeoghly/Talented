import 'server-only';
import * as Sentry from '@sentry/node';
import { SENTRY_DATA_COLLECTION, scrubBreadcrumb, scrubEvent, withoutDroppedIntegrations } from '@talented/core';

/**
 * Error reports for the website's server (B11). Only server-side errors are sent:
 * the pages run no Sentry code in the browser, so the CSP stays as it is. Same
 * scrubbing as the API (packages/core scrub.ts).
 */
export function initSentry(dsn: string) {
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? 'production',
    release: process.env.RELEASE || process.env.K_REVISION || undefined,
    tracesSampleRate: 0,
    maxBreadcrumbs: 30,
    integrations: withoutDroppedIntegrations,
    dataCollection: { ...SENTRY_DATA_COLLECTION, mcp: { inputs: false, outputs: false } },
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
}

export function reportError(err: unknown, tags: Record<string, string>) {
  Sentry.captureException(err, { tags });
}
