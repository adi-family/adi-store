// Bring the committed data up to date with what is published. Run daily by
// .github/workflows/publish.yml, and by hand as `bun run refresh`.
//
//   1. Fetch the manifest and check it whole, with the same code the pages are built by. A
//      manifest that fails is not written: the script exits non-zero, and the site stays on the
//      last listing that passed.
//   2. For every pin that has no entry in data/facts.json yet, ask GitHub about the commit. A pin
//      never changes, so each is asked about once; an answer that could not be had today is
//      simply tried again tomorrow.
//
// Nothing here writes a date or a counter of its own. An unchanged marketplace leaves both files
// byte-identical, which is what lets the workflow skip the deploy and every cached page stay
// cached.
//
//   --facts-only   skip step 1 and work from the committed manifest
//
// GITHUB_TOKEN (or GH_TOKEN) is optional: it only raises the API's rate limit.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SOURCE_URL } from '../src/site';
import type { FactBook, Facts } from '../src/store/facts';
import { github, parse, pin, type Bundle } from '../src/store/manifest';

const ROOT = path.resolve(import.meta.dirname, '..');
const MANIFEST = path.join(ROOT, 'data/marketplace.json');
const FACTS = path.join(ROOT, 'data/facts.json');

async function readText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return undefined;
  }
}

async function fetchManifest(): Promise<Bundle[]> {
  const response = await fetch(SOURCE_URL, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${SOURCE_URL} answered ${response.status}`);
  const body = await response.text();
  const { bundles } = parse(JSON.parse(body));
  if ((await readText(MANIFEST)) === body) {
    console.log(`manifest: unchanged (${bundles.length} entries)`);
  } else {
    await writeFile(MANIFEST, body);
    console.log(`manifest: updated (${bundles.length} entries)`);
  }
  return bundles;
}

/** The API said to stop asking. Whatever was learned so far is kept; the rest waits for the next run. */
class RateLimited extends Error {}

const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

async function api<T>(route: string): Promise<T | undefined> {
  const response = await fetch(`https://api.github.com${route}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'adi-store-build',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 403 || response.status === 429) throw new RateLimited(`GitHub API: ${response.status} on ${route}`);
  // 404 and 422 are answers, not failures: no such commit, no licence file.
  if (!response.ok) return undefined;
  return (await response.json()) as T;
}

async function lookUp(bundle: Bundle): Promise<Facts | undefined> {
  const repo = github(bundle);
  if (!repo) return undefined;
  const base = `/repos/${repo.owner}/${repo.name}`;

  const commit = await api<{ sha: string; commit: { committer?: { date?: string } } }>(`${base}/commits/${bundle.commit}`);
  // The API also resolves a prefix or a branch name; only the exact object counts as the pin existing.
  if (commit?.sha?.toLowerCase() !== bundle.commit) return undefined;
  const facts: Facts = { checked: true };
  if (commit.commit.committer?.date) facts.committed = commit.commit.committer.date;

  const tree = await api<{ truncated: boolean; tree: { type: string; size?: number }[] }>(
    `${base}/git/trees/${bundle.commit}?recursive=1`,
  );
  if (tree && !tree.truncated) {
    const blobs = tree.tree.filter((entry) => entry.type === 'blob');
    facts.files = blobs.length;
    facts.bytes = blobs.reduce((sum, blob) => sum + (blob.size ?? 0), 0);
  }

  const licence = await api<{ license?: { spdx_id?: string } }>(`${base}/license?ref=${bundle.commit}`);
  const spdx = licence?.license?.spdx_id;
  // NOASSERTION is the host saying it found a file and could not name it — not a licence to print.
  if (spdx && spdx !== 'NOASSERTION') facts.license = spdx;

  return facts;
}

async function refreshFacts(bundles: Bundle[]): Promise<void> {
  const before = await readText(FACTS);
  const known: FactBook = before ? (JSON.parse(before) as FactBook) : {};
  const book: FactBook = {};
  let asked = 0;
  let limited = false;

  for (const bundle of bundles) {
    const key = pin(bundle);
    if (known[key]) {
      book[key] = known[key];
      continue;
    }
    if (limited || !github(bundle)) continue;
    try {
      const facts = await lookUp(bundle);
      asked += 1;
      if (facts) book[key] = facts;
      else console.warn(`facts: ${key} — GitHub does not return this commit from this repository`);
    } catch (error) {
      if (error instanceof RateLimited) {
        limited = true;
        console.warn(`facts: ${error.message}; the remaining pins wait for the next run`);
      } else {
        console.warn(`facts: ${key} — ${(error as Error).message}`);
      }
    }
  }

  // Keys sorted, so the file's diff is the pins that changed and nothing else.
  const sorted = Object.fromEntries(Object.entries(book).sort(([a], [b]) => a.localeCompare(b)));
  const after = `${JSON.stringify(sorted, null, 2)}\n`;
  if (after !== before) await writeFile(FACTS, after);
  console.log(`facts: ${Object.keys(sorted).length} of ${bundles.length} pins known, ${asked} looked up${after === before ? '' : ' (file updated)'}`);
}

const factsOnly = process.argv.includes('--facts-only');
const bundles = factsOnly ? parse(JSON.parse((await readText(MANIFEST)) ?? '{}')).bundles : await fetchManifest();
await refreshFacts(bundles);
