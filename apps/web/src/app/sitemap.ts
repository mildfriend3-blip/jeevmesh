import type { MetadataRoute } from 'next';

// Required for `output: 'export'` -- a sitemap route is otherwise treated as dynamic.
export const dynamic = 'force-static';

const SITE_URL =
  process.env.NEXT_PUBLIC_WEB_URL?.replace(/\/+$/, '') ||
  'https://jeevmesh-web.mildfriend3-actionproof.workers.dev';

/** Static export emits this as /sitemap.xml at build time. */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['', '/citizen', '/responder', '/command', '/governance', '/analytics'];
  const lastModified = new Date('2026-12-01');
  return routes.map((route) => ({
    url: route === '' ? `${SITE_URL}/` : `${SITE_URL}${route}/`,
    lastModified,
    changeFrequency: route === '' ? 'weekly' : 'monthly',
    priority: route === '' ? 1 : 0.7,
  }));
}
