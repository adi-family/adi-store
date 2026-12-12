// The site's data, loaded once per build: the committed manifest, what is known about each pin,
// and which file each picture became. The pages ask this module; nothing else reads a file.
//
// `data/marketplace.json` is a byte-for-byte copy of the published manifest, committed — so a
// build publishes a listing somebody can point at in the history, never whatever a host
// answered with mid-build. `data/marketplace.local.json` wins when present and is gitignored:
// it is for designing against entries nobody has published.
//
// `import.meta.glob` rather than a plain import for the two files that may not exist, because a
// missing import is a build error and a missing glob entry is an empty object.

import { FEATURED } from '../site';
import type { Asset, AssetBook, Role } from './assets';
import { mediaKey } from './assets';
import type { FactBook, Facts } from './facts';
import {
  bundleCategories,
  CATEGORIES,
  carries,
  categoryMeta,
  keywords,
  parse,
  pin,
  released,
  tagSlug,
  type Bundle,
  type Category,
  type CategoryMeta,
  type Kind,
  type Manifest,
} from './manifest';

type Loaded<T> = Record<string, { default: T }>;

const local = import.meta.glob('../../data/marketplace.local.json', { eager: true }) as Loaded<unknown>;
const published = import.meta.glob('../../data/marketplace.json', { eager: true }) as Loaded<unknown>;
const factFiles = import.meta.glob('../../data/facts.json', { eager: true }) as Loaded<FactBook>;
const mediaFiles = import.meta.glob('./media.gen.json', { eager: true }) as Loaded<AssetBook>;

const raw = Object.values(local)[0]?.default ?? Object.values(published)[0]?.default;
const MANIFEST: Manifest = raw ? parse(raw) : { bundles: [] };
const FACTS: FactBook = Object.values(factFiles)[0]?.default ?? {};
const MEDIA: AssetBook | undefined = Object.values(mediaFiles)[0]?.default;

/** Every bundle, in the order the manifest publishes them. */
export function bundles(): Bundle[] {
  return MANIFEST.bundles;
}

/** What the repository host said about this bundle's pin, if it has been asked. */
export function facts(bundle: Bundle): Facts | undefined {
  return FACTS[pin(bundle)];
}

/**
 * The file a manifest's picture became. A miss is a build error rather than a broken image: it
 * means the pages and scripts/media.ts disagree about what the manifest names.
 */
export function asset(url: string | undefined, role: Role): Asset | undefined {
  const u = url?.trim();
  if (!u) return undefined;
  const found = MEDIA?.[mediaKey(u, role)];
  if (!found) {
    throw new Error(`no file for ${u.slice(0, 80)} (${role}) — run \`bun run media\`, which \`bun run dev\` and \`bun run build\` do first`);
  }
  return found;
}

/** The item the front page leads with (site.ts, `FEATURED`), when there is one worth leading with. */
export function featured(): Bundle | undefined {
  const named = FEATURED && bundles().find((bundle) => bundle.slug === FEATURED);
  return named || bundles().find((bundle) => (bundle.gallery ?? []).length > 0);
}

/**
 * The day a bundle's listed version dates from, `YYYY-MM-DD`: the publisher's own `released`,
 * else the day its pinned commit was made.
 */
export function dated(bundle: Bundle): string | undefined {
  return released(bundle) ?? facts(bundle)?.committed?.slice(0, 10);
}

/** The most recently dated bundles, newest first. A bundle with no known date is not "recent". */
export function recent(count: number): Bundle[] {
  return bundles()
    .map((bundle, order) => ({ bundle, order, at: dated(bundle) }))
    .filter((entry): entry is { bundle: Bundle; order: number; at: string } => Boolean(entry.at))
    .sort((a, b) => b.at.localeCompare(a.at) || a.order - b.order)
    .slice(0, count)
    .map(({ bundle }) => bundle);
}

// ---- categories: the primary way to organise and browse the store ------------------------------
// Every bundle declares one required primary `category` (used in its URL `/<category>/<slug>/`)
// and up to two additional `categories`. A category page `/<category>/` lists every bundle whose
// primary or additional categories include it, with primary matches first.

export type CategoryShelf = CategoryMeta & {
  items: Bundle[];
};

/** Every curated category with at least one bundle, in catalog order. */
export function categoryShelves(): CategoryShelf[] {
  const all = bundles();
  return CATEGORIES.map((cat) => {
    const primary = all.filter((bundle) => bundle.category === cat.slug);
    const secondary = all.filter((bundle) => bundle.category !== cat.slug && bundle.categories?.includes(cat.slug));
    return { ...cat, items: [...primary, ...secondary] };
  }).filter((cat) => cat.items.length > 0);
}

/** The category shelf for a slug, when at least one bundle belongs to it. */
export function categoryShelf(slug: Category): CategoryShelf | undefined {
  return categoryShelves().find((cat) => cat.slug === slug);
}

/** The primary category metadata for a bundle. */
export function primaryCategory(bundle: Bundle): CategoryMeta {
  return categoryMeta(bundle.category);
}

// ---- tags: the pages between the shelf and an item ---------------------------------------------
// A keyword two items share is a page, `/tag/<slug>/`, listing them. One item's keyword is not —
// a page that lists one thing is the item's own page with less on it.

export interface Hub {
  slug: string;
  /** The keyword as the first item to carry it spelled it. */
  word: string;
  items: Bundle[];
}

/** Every keyword at least two items carry, most-carried first. */
export function hubs(): Hub[] {
  const found = new Map<string, Hub>();
  for (const bundle of bundles()) {
    for (const word of keywords(bundle)) {
      const slug = tagSlug(word);
      if (!slug) continue;
      const hub = found.get(slug) ?? { slug, word, items: [] };
      if (!hub.items.includes(bundle)) hub.items.push(bundle);
      found.set(slug, hub);
    }
  }
  return [...found.values()]
    .filter((hub) => hub.items.length > 1)
    .sort((a, b) => b.items.length - a.items.length || a.word.localeCompare(b.word));
}

/** The page for a keyword, when it has one. */
export function hub(word: string): Hub | undefined {
  const slug = tagSlug(word);
  return hubs().find((candidate) => candidate.slug === slug);
}

/**
 * Where an item sits on the shelf, for its breadcrumb: its first keyword that is a page. First,
 * because the order of an entry's keywords is its publisher saying which matters most — but
 * never a keyword that is the item's own name, which would read "n8n › n8n".
 */
export function section(bundle: Bundle): Hub | undefined {
  const own = new Set([tagSlug(bundle.name), tagSlug(bundle.slug)]);
  for (const word of keywords(bundle)) {
    const found = hub(word);
    if (found && !own.has(found.slug)) return found;
  }
  return undefined;
}

/**
 * A few other items, nearest first: the more keywords two entries share, the nearer. Ties — and
 * an item that shares nothing with anything — fall back to the manifest's own order, so every
 * item's page links on to others.
 */
export function related(bundle: Bundle, count = 3): Bundle[] {
  const mineTags = new Set(keywords(bundle).map(tagSlug));
  const mineCats = new Set(bundleCategories(bundle));
  return bundles()
    .filter((other) => other.slug !== bundle.slug)
    .map((other, order) => ({
      other,
      order,
      samePrimary: other.category === bundle.category ? 1 : 0,
      sharedCats: bundleCategories(other).filter((cat) => mineCats.has(cat)).length,
      sharedTags: keywords(other).filter((word) => mineTags.has(tagSlug(word))).length,
    }))
    .sort((a, b) => b.samePrimary - a.samePrimary || b.sharedCats - a.sharedCats || b.sharedTags - a.sharedTags || a.order - b.order)
    .slice(0, count)
    .map(({ other }) => other);
}

// ---- kinds: the other way to browse -------------------------------------------------------------
// "Show me the agents." A kind is a page, `/kind/<slug>/`, when at least one bundle carries an
// element of it. The slug is the kind's directory name in a bundle repository (mono ›
// `Kind::dir`), so the address reads the way an install address does.
//
// `project` is a kind and is not a page: a project scaffold is where a bundle files its own
// parts, not something anybody goes looking for.

export interface Shelf {
  kind: Kind;
  slug: string;
  /** "Dashboards" */
  title: string;
  /** What the kind is, in a phrase a newcomer can read. */
  blurb: string;
  icon: string;
  items: Bundle[];
}

const SHELVES: Omit<Shelf, 'items'>[] = [
  { kind: 'dashboard', slug: 'dashboards', title: 'Dashboards', blurb: 'Apps with a page of their own', icon: 'layout-dashboard' },
  { kind: 'agent', slug: 'agents', title: 'Agents', blurb: 'Assistants with a brief and tools', icon: 'bot' },
  { kind: 'tool', slug: 'tools', title: 'Tools', blurb: 'Commands an agent can run', icon: 'wrench' },
  { kind: 'service', slug: 'services', title: 'Hive services', blurb: 'Background servers behind the front door', icon: 'server' },
  { kind: 'mcp', slug: 'mcp', title: 'MCP servers', blurb: 'Outside systems an agent can reach', icon: 'plug' },
  { kind: 'trigger', slug: 'triggers', title: 'Triggers', blurb: 'Code that fires on an event', icon: 'zap' },
  { kind: 'llm', slug: 'llm', title: 'LLM backends', blurb: 'Ways to answer a turn', icon: 'brain' },
  { kind: 'embedding', slug: 'embeddings', title: 'Embedding backends', blurb: 'Ways to turn text into vectors', icon: 'scan-line' },
  { kind: 'template', slug: 'templates', title: 'Dashboard templates', blurb: 'Starting points for a new dashboard', icon: 'file-code' },
  { kind: 'binary', slug: 'binaries', title: 'Binaries', blurb: 'Downloadable command-line programs', icon: 'download' },
];

/**
 * Whether a tag says what a kind already does: `agent` beside the Agents page, `mcp` beside MCP
 * servers. Such a tag keeps its own page — an item's tags still link to it — but a row that
 * offers both is offering one list twice.
 */
export function shadowsKind(hub: Hub): boolean {
  return SHELVES.some((shelf) => hub.slug === shelf.kind || hub.slug === shelf.slug);
}

/**
 * Whether a tag repeats a category page that is already shown in the browse chips (e.g. `automation`
 * beside Automation, or `game` beside Games).
 */
export function shadowsCategory(hub: Hub): boolean {
  return categoryShelves().some((cat) => hub.slug === cat.slug || `${hub.slug}s` === cat.slug);
}

/** Every kind at least one bundle carries, in the order above. */
export function shelves(): Shelf[] {
  return SHELVES.map((shelf) => ({ ...shelf, items: bundles().filter((bundle) => carries(bundle, shelf.kind)) })).filter(
    (shelf) => shelf.items.length > 0,
  );
}
