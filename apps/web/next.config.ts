import type { NextConfig } from 'next';

const isStaticExport = process.env.CF_STATIC_EXPORT === '1';
const apiUrl = process.env.NEXT_PUBLIC_API_URL;

if (isStaticExport && !apiUrl) {
  // A static export bakes NEXT_PUBLIC_* in at build time. Without it the bundle
  // silently falls back to http://localhost:4000, so every portal on the public
  // deployment would fail its API calls -- loudly at build time instead.
  throw new Error(
    'CF_STATIC_EXPORT=1 requires NEXT_PUBLIC_API_URL. ' +
      'Use `npm run build:cf:web`, or pass it explicitly.'
  );
}

const nextConfig: NextConfig = {
  transpilePackages: ['@jeevmesh/shared'],
  output: isStaticExport ? 'export' : undefined,
  trailingSlash: isStaticExport,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_WEB_URL: process.env.NEXT_PUBLIC_WEB_URL ?? '',
  },
  // Security headers are NOT declared here: `next export` ignores them (Next
  // warns about it), so they would silently never ship. For the static
  // deployment they are emitted as a Cloudflare `_headers` file by
  // scripts/build-cf-deployments.mjs; for `next start` they come from
  // scripts/dev-headers.mjs in the dev server only.
};

export default nextConfig;
