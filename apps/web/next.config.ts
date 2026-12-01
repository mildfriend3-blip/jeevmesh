import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@jeevmesh/shared'],
  output: process.env.CF_STATIC_EXPORT === '1' ? 'export' : undefined,
  trailingSlash: process.env.CF_STATIC_EXPORT === '1',
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
