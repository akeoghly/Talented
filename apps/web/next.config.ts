import type { NextConfig } from 'next';

const config: NextConfig = {
  // @talented/core ships TypeScript source.
  transpilePackages: ['@talented/core'],
  poweredByHeader: false,
};

export default config;
