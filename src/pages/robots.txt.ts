// /robots.txt — generated rather than a file in public/, so the sitemap's address always names
// the host this build is for (site.ts, `SITE_URL`).
import type { APIRoute } from 'astro';
import { absolute } from '~/store/structured';

export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${absolute('/sitemap.xml')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
