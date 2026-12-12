// The refusals. An entry this site accepts and the installer would refuse is a listing that
// offers something nobody can install — so each rule the installer enforces has a case here.
import { describe, expect, test } from 'bun:test';
import {
  bundleCategories,
  categoryHref,
  contents,
  headline,
  href,
  installAppUrl,
  installUrl,
  keywords,
  metaDescription,
  parse,
  parts,
  publisher,
  readmeBody,
  size,
  sourceLinks,
} from '../src/store/manifest';

const SHA = 'dec70b6ddee3cdf3c3c453395e0cb09f957829a0';
const entry = (over: Record<string, unknown> = {}) => ({
  slug: 'demo',
  name: 'Demo',
  category: 'utilities',
  repo: 'https://github.com/adi-family/mp-demo.git',
  commit: SHA,
  ...over,
});
const one = (over: Record<string, unknown> = {}) => parse({ bundles: [entry(over)] }).bundles[0]!;

describe('parse', () => {
  test('reads `apps`, v1\'s spelling of `bundles`', () => {
    expect(parse({ apps: [entry()] }).bundles).toHaveLength(1);
  });

  test('an empty manifest is an empty shelf, not an error', () => {
    expect(parse({}).bundles).toEqual([]);
  });

  test('normalises the pin to lower case', () => {
    expect(one({ commit: SHA.toUpperCase() }).commit).toBe(SHA);
  });

  test.each([
    ['a slug with a path in it', { slug: '../etc' }],
    ['no name', { name: ' ' }],
    ['a plaintext repository', { repo: 'http://github.com/adi-family/mp-demo.git' }],
    ['a short sha', { commit: SHA.slice(0, 7) }],
    ['a branch for a commit', { commit: 'main' }],
    ['a relative icon', { icon: 'assets/icon.svg' }],
    ['a plaintext gallery picture', { gallery: [{ url: 'http://example.com/a.png' }] }],
    ['an element with no kind', { elements: [{ name: 'x' }] }],
    ['an element name with a slash', { elements: [{ kind: 'tool', name: 'a/b' }] }],
  ])('refuses %s', (_what, over) => {
    expect(() => one(over)).toThrow(/installer would refuse/);
  });

  test('refuses two entries under one slug', () => {
    expect(() => parse({ bundles: [entry(), entry({ name: 'Other' })] })).toThrow(/another entry already uses/);
  });

  test.each([
    ['missing primary category', { category: undefined }],
    ['an unknown primary category', { category: 'not-a-category' }],
    ['categories as a string', { categories: 'developer' }],
    ['more than two additional categories', { categories: ['developer', 'productivity', 'ai'] }],
    ['an unknown additional category', { categories: ['unknown'] }],
    ['an additional category repeating primary', { category: 'news', categories: ['news'] }],
    ['duplicate additional categories', { category: 'news', categories: ['ai', 'ai'] }],
    ['features as a string', { features: 'fast' }],
    ['an empty keyword', { keywords: ['game', ' '] }],
    ['a day that does not exist', { released: '2026-02-30' }],
    ['a publisher with a plaintext url', { publisher: { name: 'x', url: 'http://x.example' } }],
    ['an faq entry with no answer', { faq: [{ q: 'Why?' }] }],
    ['a release with no version', { changelog: [{ notes: ['x'] }] }],
  ])('will not build a page from %s', (_what, over) => {
    expect(() => one(over)).toThrow(/cannot read/);
  });

  test('normalises category and additional categories and builds category-based URLs', () => {
    const item = one({ category: ' News ', categories: ['Productivity', 'ai'] });
    expect(item.category).toBe('news');
    expect(item.categories).toEqual(['productivity', 'ai']);
    expect(bundleCategories(item)).toEqual(['news', 'productivity', 'ai']);
    expect(href(item)).toBe('/news/demo/');
    expect(categoryHref(item.category)).toBe('/news/');
  });

  test('accepts an inline icon: the build turns it into a file', () => {
    expect(one({ icon: 'data:image/svg+xml;utf8,<svg/>' }).icon).toStartWith('data:');
  });
});

describe('what a listing says', () => {
  const bundle = one({
    elements: [
      { kind: 'dashboard', name: 'board' },
      { kind: 'tool', name: 'a' },
      { kind: 'agent', name: 'bot' },
      { kind: 'tool', name: 'b' },
      { kind: 'from-the-future', name: 'x' },
    ],
  });

  test('counts kinds in the fixed order, and leaves out a kind it does not know', () => {
    expect(contents(bundle)).toBe('agent · 2 tools · dashboard');
    expect(parts(bundle).map((part) => part.name)).toEqual(['bot', 'a', 'b', 'board']);
  });

  test('a tagline follows the name in lower case, unless its first word is an acronym', () => {
    expect(headline(one({ tagline: 'Falling-blocks puzzle game' }))).toBe('Demo: falling-blocks puzzle game');
    expect(headline(one({ tagline: 'LLM backend for local models' }))).toBe('Demo: LLM backend for local models');
  });

  test('a long description is cut at a word for a search result', () => {
    const cut = metaDescription(one({ description: 'word '.repeat(60).trim() }));
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut).toEndWith('word…');
  });

  test('keywords are trimmed and never repeated, however they were cased', () => {
    expect(keywords(one({ keywords: [' Game ', 'game', 'puzzle'] }))).toEqual(['Game', 'puzzle']);
  });

  test('the publisher is the repository\'s owner unless the entry names one', () => {
    expect(publisher(one())).toEqual({ name: 'adi-family', url: 'https://github.com/adi-family' });
    expect(publisher(one({ publisher: { name: 'Somebody' } }))).toEqual({ name: 'Somebody', url: undefined });
    expect(publisher(one({ repo: 'https://git.example.com/a/b.git' }))).toEqual({ name: 'git.example.com' });
  });

  test('links to the code are GitHub\'s own addresses for the pin', () => {
    expect(sourceLinks(one())).toEqual({
      tree: `https://github.com/adi-family/mp-demo/tree/${SHA}`,
      commit: `https://github.com/adi-family/mp-demo/commit/${SHA}`,
      hosted: true,
    });
    expect(sourceLinks(one({ repo: 'https://git.example.com/a/b.git' })).commit).toBeUndefined();
  });

  test('a readme\'s title is dropped only when it repeats the name', () => {
    expect(readmeBody(one({ readme: '# Demo\n\nBody.' }))).toBe('Body.');
    expect(readmeBody(one({ readme: '# Something else\n\nBody.' }))).toStartWith('# Something else');
  });

  test('sizes read the way a download shows them', () => {
    expect(size(512)).toBe('512 B');
    expect(size(12_400)).toBe('12.4 KB');
    expect(size(9_300_000)).toBe('9.3 MB');
  });

  test('install links follow the marketplace handoff standard for app and browser', () => {
    const appLink = new URL(installAppUrl(bundle));
    expect(appLink.protocol).toBe('adi:');
    expect(appLink.hostname).toBe('marketplace');
    expect(appLink.pathname).toBe('/install');
    expect(appLink.searchParams.get('name')).toBe('adi');
    expect(appLink.searchParams.get('slug')).toBe('demo');
    expect(appLink.searchParams.get('source')).toStartWith('https://');

    const browserLink = new URL(installUrl(bundle, 'agents/bot'));
    expect(browserLink.origin).toBe('http://app.adi');
    expect(browserLink.pathname).toBe('/marketplace/install');
    expect(browserLink.searchParams.get('slug')).toBe('demo');
    expect(browserLink.searchParams.get('element')).toBe('agents/bot');
  });
});
