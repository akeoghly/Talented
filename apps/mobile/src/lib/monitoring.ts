import type React from 'react';
import * as Sentry from '@sentry/react-native';
import { scrubBreadcrumb, scrubEvent } from '@talented/core';

/**
 * Crash and error reports from the app (B11). Off unless EXPO_PUBLIC_SENTRY_DSN is
 * set at build time. No personal data: no IP or user details, no screenshots or
 * view hierarchy, and every event and breadcrumb passes through the same scrubber
 * as the API (packages/core scrub.ts). No performance tracing.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_APP_ENV ?? 'production',
    sendDefaultPii: false,
    tracesSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    maxBreadcrumbs: 30,
    // Session tracking sends release-health data outside beforeSend; it stays off.
    enableAutoSessionTracking: false,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
}

/** Wraps the root component so render errors are caught and reported. */
export const withMonitoring = (Root: () => React.JSX.Element) => (dsn ? Sentry.wrap(Root) : Root);
