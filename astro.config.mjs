// @ts-check
import { defineConfig } from 'astro/config';
import { SITE_URL } from './src/site.ts';

// Fully static output: `bun run build` writes plain HTML, CSS and pictures into dist/, one
// directory with an index.html per page. Nothing runs per request, on any host.
export default defineConfig({
  output: 'static',
  site: SITE_URL,
  trailingSlash: 'always',
  build: {
    // dist/apps/n8n/index.html, not dist/apps/n8n.html: clean URLs on a host that only serves files.
    format: 'directory',
    // Always a file, never inlined: a stylesheet under /_astro/ is content-hashed and cached for
    // a year (public/_headers), and it is the same file on every page. Inlined, it would be
    // downloaded again with each one.
    inlineStylesheets: 'never',
  },
  devToolbar: { enabled: false },
  vite: {
    build: {
      // The pages' one script is a file under /_astro/ like the stylesheet, not a copy inlined
      // into every page: Vite inlines anything under 4 KB unless told otherwise.
      assetsInlineLimit: 0,
    },
    server: {
      // The dev server is reached through the ADI front door as store.adi; without this Vite
      // rejects the proxied Host header.
      allowedHosts: ['.adi', 'localhost', '127.0.0.1'],
    },
  },
});
