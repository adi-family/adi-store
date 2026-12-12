// /sitemap.xml — every page there is, written from the same lists the pages are built from, so
// the two cannot disagree. An item carries the day its listed version dates from; a page with no
// such day carries no <lastmod> rather than the build's, which would claim every page changed
// every day.
import type { APIRoute } from 'astro';
import { bundles, dated, hubs, shelves } from '~/store/data';
import { href } from '~/store/manifest';
import { absolute } from '~/store/structured';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const GET: APIRoute = () => {
  const pages: { path: string; modified?: string }[] = [
    { path: '/' },
    ...bundles().map((bundle) => ({ path: href(bundle), modified: dated(bundle) })),
    ...hubs().map((hub) => ({ path: `/tag/${hub.slug}/` })),
    ...shelves().map((shelf) => ({ path: `/kind/${shelf.slug}/` })),
  ];
  const urls = pages
    .map(({ path, modified }) => `  <url><loc>${escape(absolute(path))}</loc>${modified ? `<lastmod>${modified}</lastmod>` : ''}</url>`)
    .join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
