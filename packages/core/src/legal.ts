/**
 * The version of the terms of service and privacy notice a person agrees to at
 * sign-up (SECURITY.md §4.4). Change it whenever either page changes materially:
 * the API records which version each person accepted, and when.
 * The pages themselves are on the website: apps/web/app/(legal).
 */
export const TERMS_VERSION = '2026-12-21';

export const LEGAL_PATHS = {
  terms: '/terms',
  privacy: '/privacy',
  guidelines: '/guidelines',
  noFees: '/no-fees',
} as const;
