import path from 'node:path';
import type { NextConfig } from 'next';

/** Sent on every response (F15). The CSP itself is per request, in proxy.ts. */
const securityHeaders = [
  // Browsers use HTTPS only for two years, subdomains included. Sent only by production builds.
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];

const privateLink = [
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Cache-Control', value: 'private, no-store' },
];

const config: NextConfig = {
  // A self-contained server for the container image (apps/web/Dockerfile).
  output: 'standalone',
  // The pnpm workspace root, so the standalone server includes @talented/core.
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  // @talented/core ships TypeScript source.
  transpilePackages: ['@talented/core'],
  poweredByHeader: false,
  // www.talented.sg answers too (infra/ maps it) and sends everyone to talented.sg.
  async redirects() {
    return [{
      source: '/:path*',
      has: [{ type: 'host', value: 'www\\.(?<apex>.+)' }],
      destination: 'https://:apex/:path*',
      permanent: true,
    }];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // Package links carry their access token in the URL: never send it on to
        // other sites, never let search engines or caches keep it (F9).
        source: '/p/:token*',
        headers: privateLink,
      },
      // The "This wasn't me" link from sign-in emails carries a sealed token too.
      { source: '/not-me', headers: privateLink },
    ];
  },
};

export default config;
