// A marketplace manifest: its shape, the rules it is held to, and the words a page says about
// one entry of it. Pure — no file access and nothing of Astro's — so `scripts/refresh.ts`
// validates a freshly fetched manifest with exactly the code the pages are built by.
//
// The schema is mono's (`crates/adi-marketplace/src/manifest.rs`, written out in
// `docs/marketplace.md`). The rules are re-stated here rather than shared because this is a
// different repository in a different language, so the one thing that must not drift is the
// *refusals*: an entry this file accepts and the installer would refuse is a listing that offers
// something nobody can install.
//
// Validation THROWS rather than skipping the entry. A manifest is validated whole (the
// installer's own rule): a listing that quietly hides part of what was published is worse than a
// refresh that stops and leaves yesterday's site standing.
//
// The LISTING FIELDS — `tagline`, `features`, `usage`, `requirements`, `faq`, `license`,
// `publisher`, `released`, `changelog`, `alt` on a gallery entry — are display text the installer
// ignores. Every one is optional, and a block with nothing to say is left off the page rather
// than filled with something invented.
//
// `data:` URIs are accepted here, unlike on withadi.dev/store, which refuses them on new
// versions. That rule exists because an inline picture cannot be a share image and is repeated
// in every page that draws it; this site turns every picture into a file of its own at build
// time (scripts/media.ts), so neither cost applies.

import { APP_SCHEME, PANEL, SITE_NAME, SOURCE_NAME, SOURCE_URL } from '../site';

export interface Element {
  kind: string;
  name: string;
  description?: string;
}

export interface Media {
  url: string;
  kind?: 'image' | 'video';
  caption?: string;
  poster?: string;
  /** What the picture shows, for a reader who cannot see it. The caption stands in when absent. */
  alt?: string;
}

/** One question a reader asks before installing, and its answer (inline Markdown). */
export interface Question {
  q: string;
  a: string;
}

/** One release, newest first in the list that holds it. */
export interface Release {
  version: string;
  /** `YYYY-MM-DD`. */
  date?: string;
  notes?: string[];
}

export interface Publisher {
  name: string;
  /** `https://` only: it is a link on a public page. */
  url?: string;
}

export const CATEGORIES = [
  { slug: 'ai', title: 'AI & Agents', blurb: 'Assistants, prompts, and model integrations', schemaCategory: 'UtilitiesApplication' },
  { slug: 'automation', title: 'Automation', blurb: 'Workflows, triggers, and background jobs', schemaCategory: 'BusinessApplication' },
  { slug: 'business', title: 'Business', blurb: 'CRM, operations, and team workflows', schemaCategory: 'BusinessApplication' },
  { slug: 'communication', title: 'Communication', blurb: 'Messaging, email, and notifications', schemaCategory: 'CommunicationApplication' },
  { slug: 'data', title: 'Data & Analytics', blurb: 'Databases, dashboards, and reporting', schemaCategory: 'BusinessApplication' },
  { slug: 'design', title: 'Design & Media', blurb: 'Graphics, audio, video, and creative tools', schemaCategory: 'DesignApplication' },
  { slug: 'developer', title: 'Developer Tools', blurb: 'Code, git, APIs, and engineering utilities', schemaCategory: 'DeveloperApplication' },
  { slug: 'finance', title: 'Finance', blurb: 'Invoicing, billing, and accounting', schemaCategory: 'FinanceApplication' },
  { slug: 'games', title: 'Games', blurb: 'Puzzles, arcade classics, and playable apps', schemaCategory: 'GameApplication' },
  { slug: 'news', title: 'News & Reading', blurb: 'Feeds, articles, and information triage', schemaCategory: 'NewsApplication' },
  { slug: 'productivity', title: 'Productivity', blurb: 'Notes, tasks, calendars, and personal workflows', schemaCategory: 'ProductivityApplication' },
  { slug: 'security', title: 'Security', blurb: 'Auditing, secrets, and access tools', schemaCategory: 'SecurityApplication' },
  { slug: 'utilities', title: 'Utilities', blurb: 'Everyday tools and system helpers', schemaCategory: 'UtilitiesApplication' },
] as const;

export type CategoryMeta = (typeof CATEGORIES)[number];
export type Category = CategoryMeta['slug'];

/** Maximum number of additional categories an app may declare beyond its primary `category`. */
export const MAX_ADDITIONAL_CATEGORIES = 2;

const CATEGORY_MAP = new Map<string, CategoryMeta>(CATEGORIES.map((cat) => [cat.slug, cat]));

export function isCategory(value: string): value is Category {
  return CATEGORY_MAP.has(value);
}

export function categoryMeta(slug: Category): CategoryMeta {
  return CATEGORY_MAP.get(slug)!;
}

export interface Bundle {
  slug: string;
  name: string;
  /** Primary category slug: required, forms the app's URL `/<category>/<slug>/`. */
  category: Category;
  /** Up to two additional category slugs: the app also appears on those `/<category>/` pages. */
  categories?: Category[];
  description?: string;
  /** The one-line form of the description, for a card on the shelf. */
  summary?: string;
  icon?: string;
  keywords?: string[];
  readme?: string;
  gallery?: Media[];
  version?: string;
  repo: string;
  commit: string;
  branch?: string;
  elements?: Element[];

  // ---- listing fields: display only, ignored by the installer ----
  /** What it is, as a noun phrase a search result can carry: "Falling-blocks puzzle game". */
  tagline?: string;
  features?: string[];
  /** How it is used once it is running, in Markdown. */
  usage?: string;
  /** What it needs beyond ADI itself, one line each. */
  requirements?: string[];
  faq?: Question[];
  license?: string;
  publisher?: Publisher;
  /** The day the listed version was published, `YYYY-MM-DD`. */
  released?: string;
  changelog?: Release[];
}

export interface Manifest {
  name?: string;
  bundles: Bundle[];
}

/** One safe path segment: the slug is an address coordinate and a directory of this site. */
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
/** A full git object name. A branch, a tag or a short sha is refused — the pin is the identity. */
const FULL_SHA = /^[0-9a-fA-F]{40}$/;

/**
 * Whether a URL is one the build will fetch: `https://`, or a `data:` URI carried in the manifest
 * itself. Plaintext is refused for the reason the manifest is fetched over HTTPS, and a relative
 * path is refused rather than guessed at — the manifest, the repository and this site are three
 * different origins.
 */
function fetchable(url: string, video = false): boolean {
  const u = url.trim();
  return (
    (u.startsWith('https://') && u.length > 'https://'.length) ||
    (u.startsWith('data:image/') && u.length > 'data:image/'.length) ||
    (video && u.startsWith('data:video/') && u.length > 'data:video/'.length)
  );
}

/** A calendar day that exists: `2026-02-30` has the right shape and is not one. */
function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

/** A listing field the pages cannot be built from. Not the installer's refusal: it never reads these. */
function unreadable(slug: string, field: string, want: string): never {
  throw new Error(
    `marketplace manifest: ${slug} publishes \`${field}\` in a shape the Store cannot read — it wants ${want}. ` +
      'The installer ignores this field, so the entry still installs; the Store will not build a page from it.',
  );
}

function lines(slug: string, field: string, value: unknown): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !item.trim())) {
    unreadable(slug, field, 'a list of non-empty strings');
  }
}

function text(slug: string, field: string, value: unknown): void {
  if (value !== undefined && typeof value !== 'string') unreadable(slug, field, 'a string');
}

function validateCategory(slug: string, value: unknown): Category {
  if (typeof value !== 'string' || !value.trim()) {
    unreadable(slug, 'category', `one of: ${CATEGORIES.map((c) => c.slug).join(', ')}`);
  }
  const normalized = value.trim().toLowerCase();
  if (!isCategory(normalized)) {
    unreadable(slug, 'category', `one of: ${CATEGORIES.map((c) => c.slug).join(', ')} (got "${value}")`);
  }
  return normalized;
}

function validateAdditionalCategories(slug: string, primary: Category, value: unknown): Category[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    unreadable(slug, 'categories', `a list of up to ${MAX_ADDITIONAL_CATEGORIES} category slugs`);
  }
  if (value.length > MAX_ADDITIONAL_CATEGORIES) {
    unreadable(slug, 'categories', `at most ${MAX_ADDITIONAL_CATEGORIES} additional categories (got ${value.length})`);
  }
  const seen = new Set<Category>([primary]);
  const out: Category[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      unreadable(slug, 'categories', `category slugs from: ${CATEGORIES.map((c) => c.slug).join(', ')}`);
    }
    const normalized = item.trim().toLowerCase();
    if (!isCategory(normalized)) {
      unreadable(slug, 'categories', `category slugs from: ${CATEGORIES.map((c) => c.slug).join(', ')} (got "${item}")`);
    }
    if (seen.has(normalized)) {
      unreadable(slug, 'categories', `distinct categories that do not repeat primary "${primary}" (duplicate "${normalized}")`);
    }
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

/** The listing fields, held to their shape: a page built from a string where a list was meant is a page of letters. */
function validateListing(bundle: Bundle, slug: string): void {
  text(slug, 'description', bundle.description);
  text(slug, 'summary', bundle.summary);
  text(slug, 'readme', bundle.readme);
  text(slug, 'version', bundle.version);
  text(slug, 'tagline', bundle.tagline);
  text(slug, 'usage', bundle.usage);
  text(slug, 'license', bundle.license);
  lines(slug, 'keywords', bundle.keywords);
  lines(slug, 'features', bundle.features);
  lines(slug, 'requirements', bundle.requirements);

  if (bundle.faq !== undefined) {
    const ok =
      Array.isArray(bundle.faq) &&
      bundle.faq.every((entry) => typeof entry?.q === 'string' && entry.q.trim() && typeof entry?.a === 'string' && entry.a.trim());
    if (!ok) unreadable(slug, 'faq', 'a list of { "q": "…", "a": "…" }, both non-empty');
  }

  if (bundle.publisher !== undefined) {
    const { name, url } = bundle.publisher ?? {};
    if (typeof name !== 'string' || !name.trim()) unreadable(slug, 'publisher', '{ "name": "…", "url": "https://…" } with a name');
    if (url !== undefined && !(typeof url === 'string' && url.trim().startsWith('https://'))) {
      unreadable(slug, 'publisher.url', 'an https:// URL');
    }
  }

  if (bundle.released !== undefined && !(typeof bundle.released === 'string' && isDay(bundle.released))) {
    unreadable(slug, 'released', 'a day as YYYY-MM-DD');
  }

  if (bundle.changelog !== undefined) {
    if (!Array.isArray(bundle.changelog)) unreadable(slug, 'changelog', 'a list of releases, newest first');
    for (const release of bundle.changelog) {
      if (typeof release?.version !== 'string' || !release.version.trim()) {
        unreadable(slug, 'changelog', 'a `version` on every release');
      }
      if (release.date !== undefined && !(typeof release.date === 'string' && isDay(release.date))) {
        unreadable(slug, 'changelog[].date', 'a day as YYYY-MM-DD');
      }
      lines(slug, 'changelog[].notes', release.notes);
    }
  }

  for (const media of bundle.gallery ?? []) {
    text(slug, 'gallery[].alt', media.alt);
    text(slug, 'gallery[].caption', media.caption);
  }
}

function refuse(slug: string, what: string, value: string): never {
  throw new Error(
    `marketplace manifest: ${slug} has ${what} (${value}). ` +
      'The installer would refuse this entry, so the Store will not list it — see mono › docs/marketplace.md.',
  );
}

function validate(bundle: Bundle): Bundle {
  const slug = typeof bundle?.slug === 'string' ? bundle.slug.trim() : '';
  if (!slug || !SAFE_NAME.test(slug)) refuse(String(bundle?.slug ?? '(none)'), 'a slug that is not one safe path segment', slug);
  if (typeof bundle.name !== 'string' || !bundle.name.trim()) refuse(slug, 'no name', '');
  const repo = typeof bundle.repo === 'string' ? bundle.repo.trim() : '';
  if (!(repo.startsWith('https://') || repo.startsWith('file:///'))) {
    refuse(slug, 'a repository nothing will clone', repo);
  }
  const commit = typeof bundle.commit === 'string' ? bundle.commit.trim() : '';
  if (!FULL_SHA.test(commit)) refuse(slug, 'a commit that is not a full 40-hex object name', commit);
  if (bundle.icon !== undefined && typeof bundle.icon !== 'string') refuse(slug, 'an icon that is not a URL', String(bundle.icon));
  if (bundle.icon?.trim() && !fetchable(bundle.icon)) refuse(slug, 'an icon this build will not fetch', bundle.icon.slice(0, 80));
  if (bundle.gallery !== undefined && !Array.isArray(bundle.gallery)) refuse(slug, 'a gallery that is not a list', '');
  for (const media of bundle.gallery ?? []) {
    if (typeof media?.url !== 'string' || !media.url.trim()) refuse(slug, 'a gallery entry with no URL', '');
    for (const url of [media.url, media.poster]) {
      if (url?.trim() && !fetchable(url, true)) refuse(slug, 'a gallery URL this build will not fetch', url.slice(0, 80));
    }
  }
  if (bundle.elements !== undefined && !Array.isArray(bundle.elements)) refuse(slug, 'elements that are not a list', '');
  for (const element of bundle.elements ?? []) {
    if (!element?.kind?.trim()) refuse(slug, 'an element with no kind', element?.name ?? '');
    if (!SAFE_NAME.test(element.name?.trim() ?? '')) refuse(slug, 'an element name that is not one segment', element.name ?? '');
  }
  validateListing(bundle, slug);
  const category = validateCategory(slug, bundle.category);
  const categories = validateAdditionalCategories(slug, category, bundle.categories);
  return {
    ...bundle,
    slug,
    repo,
    commit: commit.toLowerCase(),
    category,
    ...(categories !== undefined ? { categories } : {}),
  };
}

/**
 * A manifest as published, checked whole. `apps` is v1's spelling of `bundles` and is still read
 * (mono › docs/marketplace.md); the published file uses it to this day.
 */
export function parse(raw: unknown): Manifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('marketplace manifest: the file is not a JSON object');
  }
  const { name, bundles, apps } = raw as { name?: unknown; bundles?: unknown; apps?: unknown };
  const entries = bundles ?? apps ?? [];
  if (!Array.isArray(entries)) throw new Error('marketplace manifest: `bundles` is not a list');
  const checked = entries.map((entry) => validate(entry as Bundle));
  const seen = new Set<string>();
  for (const { slug } of checked) {
    // Two entries under one slug are one address and one directory of this site.
    if (seen.has(slug.toLowerCase())) refuse(slug, 'a slug another entry already uses', slug);
    seen.add(slug.toLowerCase());
  }
  return { name: typeof name === 'string' ? name : undefined, bundles: checked };
}

/** A version as an identity: the pin is what a version *is* here. */
export function pin(bundle: Bundle): string {
  return `${bundle.slug}@${bundle.commit}`;
}

// ---- the words a listing says about an entry -------------------------------------------------
// The control panel says these too (`crates/adi-webapp/src/pages/marketplace.rs`). A person who
// reads "agent · 2 tools · dashboard" here and then installs the bundle sees the same phrase in
// their own panel, and two spellings of one fact read as two facts.

/** The eleven kinds, in the fixed order every listing sorts them by (mono › `Kind::ALL`). */
const KINDS = [
  'agent',
  'tool',
  'dashboard',
  'llm',
  'embedding',
  'service',
  'trigger',
  'project',
  'template',
  'mcp',
  'binary',
] as const;
export type Kind = (typeof KINDS)[number];

const LABELS: Record<Kind, [singular: string, plural: string]> = {
  agent: ['agent', 'agents'],
  tool: ['tool', 'tools'],
  dashboard: ['dashboard', 'dashboards'],
  llm: ['LLM backend', 'LLM backends'],
  embedding: ['embedding backend', 'embedding backends'],
  service: ['hive service', 'hive services'],
  trigger: ['trigger', 'triggers'],
  project: ['project', 'projects'],
  template: ['dashboard template', 'dashboard templates'],
  mcp: ['MCP server', 'MCP servers'],
  binary: ['binary', 'binaries'],
};

/** The icon for a kind — the panel's own `kind_icon`, kind for kind (DESIGN.md §9). */
const ICONS: Record<Kind, string> = {
  agent: 'bot',
  tool: 'wrench',
  dashboard: 'layout-dashboard',
  llm: 'brain',
  embedding: 'scan-line',
  service: 'server',
  trigger: 'zap',
  project: 'folder',
  template: 'file-code',
  mcp: 'plug',
  binary: 'download',
};

function isKind(word: string): word is Kind {
  return (KINDS as readonly string[]).includes(word);
}

/** A label as a heading says it: sentence case, so the first letter and nothing else. */
function sentence(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export interface Part {
  kind: Kind;
  /** The kind as a card's label says it: "Dashboard", "MCP server". */
  label: string;
  icon: string;
  name: string;
  description?: string;
}

/**
 * What the bundle carries, one entry per element, in KINDS order. An element whose kind this
 * build does not know is left out — the installer's own tolerance for a word newer than itself.
 */
export function parts(bundle: Bundle): Part[] {
  return (bundle.elements ?? [])
    .map((element) => ({ element, kind: element.kind?.trim() ?? '' }))
    .filter((e): e is { element: Element; kind: Kind } => isKind(e.kind))
    .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))
    .map(({ kind, element }) => ({
      kind,
      label: sentence(LABELS[kind][0]),
      icon: ICONS[kind],
      name: element.name.trim(),
      description: element.description?.trim() || undefined,
    }));
}

/** Whether the bundle carries at least one element of a kind. */
export function carries(bundle: Bundle, kind: Kind): boolean {
  return parts(bundle).some((part) => part.kind === kind);
}

/**
 * What a bundle carries, as a shelf label says it: "agent · 2 tools · dashboard".
 *
 * Not "4 elements": the count is the one thing about a bundle nobody is shopping for, and the
 * kinds are the thing they are.
 */
export function contents(bundle: Bundle): string {
  const mine = parts(bundle);
  return KINDS.flatMap((kind) => {
    const n = mine.filter((part) => part.kind === kind).length;
    if (n === 0) return [];
    return [n === 1 ? LABELS[kind][0] : `${n} ${LABELS[kind][1]}`];
  }).join(' · ');
}

/** How an entry is addressed on a machine: `<marketplace>/<slug>`. */
export function address(bundle: Bundle): string {
  return `${SOURCE_NAME}/${bundle.slug}`;
}

function installQuery(bundle: Bundle, element?: string): string {
  const params = new URLSearchParams({
    source: SOURCE_URL,
    name: SOURCE_NAME,
    slug: bundle.slug,
  });
  if (element) params.set('element', element);
  return params.toString();
}

/** Deep link that opens the standardized install handoff directly in the ADI app. */
export function installAppUrl(bundle: Bundle, element?: string): string {
  return `${APP_SCHEME}/install?${installQuery(bundle, element)}`;
}

/** Browser link that opens the standardized install handoff in the reader's local panel. */
export function installUrl(bundle: Bundle, element?: string): string {
  return `${PANEL}/install?${installQuery(bundle, element)}`;
}

/** Every category an item belongs to, primary first. */
export function bundleCategories(bundle: Bundle): Category[] {
  return [bundle.category, ...(bundle.categories ?? [])];
}

/** A category page's path on this site. */
export function categoryHref(category: Category): string {
  return `/${category}/`;
}

/** This item's page on this site. */
export function href(bundle: Bundle): string {
  return `/${bundle.category}/${bundle.slug}/`;
}

/** A repository as a listing says it: the host and path, scheme and `.git` dropped. */
export function repoShort(repo: string): string {
  if (repo.startsWith('https://')) return repo.slice('https://'.length).replace(/\.git$/, '');
  if (!repo.startsWith('file://')) return repo;
  const tail = repo.slice('file://'.length).replace(/\/$/, '').replace(/\.git$/, '').split('/');
  return `…/${tail.slice(-2).join('/')}`;
}

/** `owner/name` when the repository is on GitHub, where a path is an account and a repository by construction. */
export function github(bundle: Bundle): { owner: string; name: string; web: string } | undefined {
  if (!bundle.repo.startsWith('https://')) return undefined;
  const { host, pathname } = new URL(bundle.repo);
  const [owner, name] = pathname.replace(/\.git$/, '').split('/').filter(Boolean);
  if (host !== 'github.com' || !owner || !name) return undefined;
  return { owner, name, web: `https://github.com/${owner}/${name}` };
}

/**
 * Where a reader looks at the code: the files as they are at the pin, and the pinned commit
 * itself. Both only on GitHub — another host's URLs for these are a guess — and elsewhere the
 * repository's own address stands in for the first.
 */
export function sourceLinks(bundle: Bundle): { tree?: string; commit?: string; hosted: boolean } {
  const hub = github(bundle);
  if (hub) return { tree: `${hub.web}/tree/${bundle.commit}`, commit: `${hub.web}/commit/${bundle.commit}`, hosted: true };
  if (bundle.repo.startsWith('https://')) return { tree: bundle.repo.replace(/\.git$/, ''), hosted: false };
  return { hosted: false };
}

/** The pin, at the length a person compares by eye. The item's page prints the whole of it too. */
export function shortCommit(commit: string): string {
  return commit.slice(0, 7);
}

/** Whether a gallery entry is a clip, by what it says or by what its URL ends in. */
export function isVideo(media: Media): boolean {
  if (media.kind) return media.kind === 'video';
  const path = media.url.toLowerCase().split(/[?#]/)[0] ?? '';
  return path.startsWith('data:video/') || ['.mp4', '.webm', '.ogv', '.mov', '.m4v'].some((ext) => path.endsWith(ext));
}

/** Keywords as a page shows them: trimmed, blanks dropped, no term twice however it was cased. */
export function keywords(bundle: Bundle): string[] {
  const seen = new Set<string>();
  return (bundle.keywords ?? [])
    .map((word) => word.trim())
    .filter((word) => {
      const folded = word.toLowerCase();
      if (!word || seen.has(folded)) return false;
      seen.add(folded);
      return true;
    });
}

/** A keyword as a path segment. */
export function tagSlug(word: string): string {
  return word
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The line a card carries: the publisher's short form when there is one, else the description. */
export function line(bundle: Bundle): string | undefined {
  return bundle.summary?.trim() || bundle.description?.trim() || undefined;
}

/** As much as a search result prints before it cuts the sentence itself. */
const RESULT = 160;

/**
 * The sentence a search result gets: the description when it fits, else the publisher's own
 * short form, else the description cut at a word. An entry with no description still gets a
 * sentence — an empty meta description is the one a search engine rewrites into whatever it
 * finds first.
 */
export function metaDescription(bundle: Bundle): string {
  const own = bundle.description?.trim();
  if (!own) {
    const what = contents(bundle);
    return what
      ? `${bundle.name} — ${what} for ADI, installed from a pinned git commit.`
      : `${bundle.name} — a bundle for ADI, installed from a pinned git commit.`;
  }
  if (own.length <= RESULT) return own;
  const short = bundle.summary?.trim();
  if (short && short.length <= RESULT) return short;
  const cut = own.slice(0, RESULT - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 0)).replace(/[\s,;:.—-]+$/, '')}…`;
}

// ---- an item's page: what it says beyond the manifest's own sentences -------------------------
// Everything below is either a listing field read back with its blanks dropped, or derived from
// what the entry already states. Nothing here writes a claim about an item its publisher did not.

function trimmed(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

function list(values: string[] | undefined): string[] {
  return (values ?? []).map((value) => value.trim()).filter(Boolean);
}

/** What it is, in a phrase: the publisher's tagline, else what the bundle carries. */
export function what(bundle: Bundle): string | undefined {
  const own = trimmed(bundle.tagline);
  if (own) return own;
  const carried = contents(bundle);
  return carried ? sentence(carried) : undefined;
}

/**
 * The name and what it is — the line a share card and a search result lead with. The phrase is
 * lower-cased at its first letter when it follows the colon, unless that word is written in
 * capitals by its owner ("LLM backend").
 */
export function headline(bundle: Bundle): string {
  const phrase = trimmed(bundle.tagline) ?? (contents(bundle) ? `${contents(bundle)} for ADI` : undefined);
  if (!phrase) return bundle.name;
  const [first = ''] = phrase.split(/\s/);
  const acronym = first.length > 1 && first === first.toUpperCase();
  return `${bundle.name}: ${acronym ? phrase : phrase.charAt(0).toLowerCase() + phrase.slice(1)}`;
}

/** The `<title>`: the headline, and whose shelf it is on. */
export function pageTitle(bundle: Bundle): string {
  return `${headline(bundle)} — ${SITE_NAME}`;
}

export const features = (bundle: Bundle): string[] => list(bundle.features);
export const requirements = (bundle: Bundle): string[] => list(bundle.requirements);
export const usage = (bundle: Bundle): string | undefined => trimmed(bundle.usage);
export const license = (bundle: Bundle): string | undefined => trimmed(bundle.license);

/**
 * The readme without a title that only repeats the page's own: every published readme opens
 * `# <name>`, which is right in a repository and on this page is a second heading saying what
 * the `<h1>` just said.
 */
export function readmeBody(bundle: Bundle): string | undefined {
  const readme = trimmed(bundle.readme);
  if (!readme) return undefined;
  const [first = '', ...rest] = readme.split('\n');
  const title = /^#\s+(.*?)\s*#*$/.exec(first.trim())?.[1];
  const same = title?.toLowerCase() === bundle.name.trim().toLowerCase();
  return same ? trimmed(rest.join('\n')) : readme;
}

/** What a picture shows, said for a reader who cannot see it. */
export function altText(bundle: Bundle, media: Media, index: number): string {
  return (
    trimmed(media.alt) ??
    trimmed(media.caption) ??
    `${bundle.name}, ${isVideo(media) ? 'clip' : 'screenshot'} ${index + 1}`
  );
}

/**
 * Who publishes it: who the entry says, else whoever owns the repository it clones from. The
 * owner is read off a GitHub URL only; any other host is named as the host — a path there may
 * mean anything.
 */
export function publisher(bundle: Bundle): Publisher | undefined {
  const own = bundle.publisher;
  if (own?.name?.trim()) return { name: own.name.trim(), url: trimmed(own.url) };
  const hub = github(bundle);
  if (hub) return { name: hub.owner, url: `https://github.com/${hub.owner}` };
  if (!bundle.repo.startsWith('https://')) return undefined;
  return { name: new URL(bundle.repo).host };
}

/** Releases as a page shows them, newest first as published. */
export function changelog(bundle: Bundle): { version: string; date?: string; notes: string[] }[] {
  return (bundle.changelog ?? []).map((release) => ({
    version: release.version.trim(),
    date: trimmed(release.date),
    notes: list(release.notes),
  }));
}

/** The day the listed version was published, when the entry says: `released`, else its changelog. */
export function released(bundle: Bundle): string | undefined {
  return trimmed(bundle.released) ?? changelog(bundle).find((r) => r.version === bundle.version?.trim())?.date;
}

/** A `YYYY-MM-DD` as a person writes it: 8 November 2026. */
export function day(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${value.slice(0, 10)}T00:00:00Z`),
  );
}

/** A size as a person reads it: 12.4 KB, 3.1 MB. Decimal units, the ones a download shows. */
export function size(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
