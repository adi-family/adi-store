// The facts about this site that no manifest carries. Everything a page prints about *where*
// things are comes from here, so moving the site, renaming it or pointing it at another
// marketplace is an edit to this file and nothing else.

/** What the site calls itself: the wordmark, the end of every `<title>`, the share card's site. */
export const SITE_NAME = 'ADI Marketplace';

/**
 * Where the site is served. Canonical links, the sitemap and share images are built from it.
 *
 * `SITE_URL` in the environment wins, so a preview deploy can name its own host without an edit.
 */
export const SITE_URL = (process.env.SITE_URL ?? 'https://store.withadi.dev').replace(/\/+$/, '');

/** The name every machine has this marketplace under: the first half of an install address. */
export const SOURCE_NAME = 'adi';

/**
 * Where the manifest is published. `scripts/refresh.ts` fetches it into `data/marketplace.json`;
 * the build itself reads only that committed copy, never the network.
 */
export const SOURCE_URL =
  process.env.MARKETPLACE_URL ??
  'https://raw.githubusercontent.com/adi-family/marketplace/main/apps/marketplace.json';

/**
 * The reader's own control panel, which is where installing happens.
 *
 * `app.adi` is local DNS: it resolves on a machine running ADI and nowhere else. Both
 * `adi://marketplace/install?...` (native desktop/iOS app) and
 * `http://app.adi/marketplace/install?...` (browser panel) land on the same handoff page, which
 * checks whether this marketplace is already added, proposes adding & syncing it if not, and then
 * opens the install dialog for the selected bundle.
 */
export const PANEL = 'http://app.adi/marketplace';

/** Custom URL scheme for opening the same install handoff directly inside the ADI app. */
export const APP_SCHEME = 'adi://marketplace';

/** Where somebody without ADI gets it. */
export const DOWNLOAD_URL = 'https://withadi.dev/#download';

/** ADI's own site, for the footer and the licence answer. */
export const HOME_URL = 'https://withadi.dev';
export const PRICING_URL = 'https://withadi.dev/pricing/';

/** How to get an item listed: the marketplace repository's own README. */
export const PUBLISH_URL = 'https://github.com/adi-family/marketplace#publish-an-app';
export const MARKETPLACE_REPO = 'https://github.com/adi-family/marketplace';

/**
 * The slug of the item the front page leads with. Left `undefined`, it is the first item in the
 * manifest that publishes a picture — the manifest's own order is its publisher's, and an item
 * with nothing to show makes a poor lead.
 */
export const FEATURED: string | undefined = undefined;
