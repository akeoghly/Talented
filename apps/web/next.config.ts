import type { NextConfig } from 'next';

const config: NextConfig = {
  // @talented/core ships TypeScript source.
  transpilePackages: ['@talented/core'],
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Package links carry their access token in the URL: never send it on to
        // other sites, never let search engines or caches keep it (F9).
        source: '/p/:token*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
    ];
  },
};

export default config;
