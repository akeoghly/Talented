// Writes dist/_headers for the web app's host (Cloudflare Pages), SECURITY.md F15.
// Run after `expo export --platform web`; the CSP names the API from EXPO_PUBLIC_API_URL.
import { writeFileSync } from 'node:fs';

const api = new URL(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').origin;
// Photo links: R2 on servers (https://<account>.r2.cloudflarestorage.com); locally the API serves them.
const media = process.env.EXPO_PUBLIC_MEDIA_ORIGIN ? new URL(process.env.EXPO_PUBLIC_MEDIA_ORIGIN).origin : api;
// Error reports go to Sentry's ingest host when a DSN is built in (B11).
const sentry = process.env.EXPO_PUBLIC_SENTRY_DSN ? new URL(process.env.EXPO_PUBLIC_SENTRY_DSN).origin : '';
const local = api.startsWith('http://localhost') || api.startsWith('http://127.0.0.1');

const csp = [
  "default-src 'self'",
  "script-src 'self'", // the export has no inline scripts
  "style-src 'self' 'unsafe-inline'", // React Native Web writes its styles at run time
  `img-src 'self' data: blob: ${[...new Set([api, media])].join(' ')}`,
  "font-src 'self' data:",
  `connect-src 'self' ${[api, sentry].filter(Boolean).join(' ')} blob: data:`, // the photo picker hands back a blob: or data: URL to read
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(local ? [] : ['upgrade-insecure-requests']),
].join('; ');

const headers = [
  `Content-Security-Policy: ${csp}`,
  ...(local ? [] : ['Strict-Transport-Security: max-age=63072000; includeSubDomains']),
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy: same-origin',
];

writeFileSync('dist/_headers', `/*\n${headers.map((h) => `  ${h}`).join('\n')}\n`);
console.log(`dist/_headers written (API ${api})`);
