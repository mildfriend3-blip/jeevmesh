import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@jeevmesh/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
