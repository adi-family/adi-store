# ADI Marketplace

The ADI Marketplace as a website: one page per item, built from the published
`marketplace.json` into plain directories of `index.html`.

Nothing runs per request. The output of a build is a directory any CDN or static host can
serve, and an unchanged manifest builds a byte-identical directory.

## How it works

```
marketplace.json ──refresh──▶ data/marketplace.json ─┐
(the published manifest)      data/facts.json        ├─build──▶ dist/ ──deploy──▶ CDN
                                                     │
        every icon and screenshot ──media──▶ public/media/ ─┘
```

1. **Refresh** (`bun run refresh`) fetches the manifest, validates the whole of it, and only
   then replaces `data/marketplace.json`. It also asks GitHub about each pinned commit — does
   it exist, when was it committed, how many files, how many bytes, which licence — and keeps
   the answers in `data/facts.json`, keyed by `<slug>@<commit>`. A pin never changes, so each
   is looked up once.
2. **Media** (`bun run media`, run by `dev` and `build`) downloads every icon and gallery
   picture the manifest names, identifies each by its own bytes, re-encodes rasters to WebP
   at the sizes the pages use, and writes them under `public/media/` with content-hashed
   names. The site never hotlinks a publisher's file.
3. **Build** (`bun run build`) renders the pages with Astro into `dist/`.

Both data files are committed. A build reads only what is in the repository, so the same
commit always builds the same site, and the daily job has something to diff against.

## Commands

| command | what it does |
| --- | --- |
| `bun install` | install dependencies |
| `bun run refresh` | fetch the manifest and look up any new pins (`--facts-only` skips the fetch) |
| `bun run dev` | mirror the pictures, then serve on `127.0.0.1:4331` (`PORT` to change) |
| `bun run build` | mirror the pictures, then build `dist/` |
| `bun run preview` | serve `dist/` as built |
| `bun test` | the manifest's refusals and the Markdown parser |
| `bun run check` | type-check the pages and scripts |
| `bun run deploy` | `wrangler deploy` — upload `dist/` |

Environment:

| variable | default | for |
| --- | --- | --- |
| `SITE_URL` | `https://store.withadi.dev` | the origin in canonical links, the sitemap and share images |
| `MARKETPLACE_URL` | the official manifest | building from another manifest |
| `GITHUB_TOKEN` / `GH_TOKEN` | none | a higher GitHub API limit for `refresh`; unauthenticated works for a handful of new pins |

To try an entry before it is published, put a manifest at `data/marketplace.local.json`. It
is ignored by git and wins over the committed copy.

## What is on a page

- `/` — the shelf: a featured item, every bundle, the ways to narrow it, and search.
- `/apps/<slug>/` — one item: what it is, what is inside, how to install it, its pictures,
  its readme, the facts about its pinned commit.
- `/tag/<tag>/` — every keyword at least two items share.
- `/kind/<kind>/` — every element kind at least one bundle carries.
- `/sitemap.xml`, `/robots.txt`, `/404.html`.

Search filters the cards already on the front page. There is no index to fetch and no
endpoint to ask.

**Install** is a link. The page asks the reader's own machine whether ADI answers at
`app.adi`; if it does, the button hands the item to the panel's install dialog
(`http://app.adi/marketplace/store/<slug>?install=1`), and if it does not, the button
offers ADI instead. The terminal command is on the page either way.

**Verified** means one thing: GitHub returns the pinned commit from the named repository.
It is not a review of the code.

## What is deliberately not here

No install counts, ratings, "installed" state or update badges: each would need live data or
an account. When that changes, the pages stay static and the live part is fetched into them.

## Deploying

`dist/` is the whole site. Two ways to serve it:

**Cloudflare Workers static assets** (what `wrangler.jsonc` and the workflow are set up
for). No worker script runs; Cloudflare's asset server answers every request with a file.

1. Create a Cloudflare API token from the *Edit Cloudflare Workers* template.
2. Add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Push. The first deploy creates the worker `adi-store` at its `workers.dev` address.
4. Attach the domain under the worker's *Domains & Routes*, and set `SITE_URL` to match if
   it is not `store.withadi.dev`.

Until the secrets exist the workflow still refreshes, builds and commits. It skips only the
upload, and says so.

**Any other static host.** Upload `dist/`. Map a path to its `index.html`, serve
`404.html` for anything else, and carry over the rules in `public/_headers` — they are in
Cloudflare's format, and the comments there say what each is for.

## Updating once a day

`.github/workflows/publish.yml` runs daily, on every push to `main`, and by hand.

The daily run fetches the manifest and stops if nothing changed: the site that is up is
already the right one, and not deploying keeps every cached page cached. If the manifest did
change, the job builds from it, commits the new `data/`, and deploys. A manifest that fails
validation, or a picture that cannot be fetched, fails the build — nothing is committed or
deployed, and the site stays on the last listing that passed.

GitHub pauses scheduled workflows in a public repository after 60 days without activity. The
daily commits reset that only when the manifest changes; if the schedule ever goes quiet,
re-enable it under *Actions*.

## Caching

| path | policy | why it is safe |
| --- | --- | --- |
| `/_astro/*` | one year, immutable | the stylesheet, script and fonts are named by their content |
| `/media/*` | one year, immutable | every picture is named by its content |
| HTML | revalidated on each visit | one conditional request, answered *not modified* from the edge; a deploy is visible at once |

The pages carry no build date and no counter, so a rebuild of an unchanged manifest changes
no file and invalidates nothing.

## Layout

```
data/            the manifest and the commit facts — committed, and the build's only input
scripts/         refresh.ts (fetch + facts), media.ts (pictures), tokens.sh (design tokens)
src/store/       the manifest's types and rules, the Markdown parser, structured data
src/components/  the card, the gallery, the header, the command block
src/pages/       the routes above
src/styles/      tokens.css (generated), fonts.css, global.css
public/_headers  cache and security headers
test/            bun tests
```

## Design

The site follows the ADI design system. `src/styles/tokens.css` is a generated copy of the
mono repository's `design/tokens.css` (`scripts/tokens.sh` refreshes it, given a checkout at
`~/adi-family`); no colour is written anywhere else. The rules that shape the pages most:
the accent fills one thing per page, the install button; headings are sentence case; icons
are Lucide; nothing casts a shadow.

## A publisher's text is data

A manifest entry is written by whoever published it. Its Markdown is parsed into a tree and
rendered element by element, never inserted as HTML, and a link is live only if it is
`https`, `http` or `mailto`. Its pictures are re-encoded by the build, or — for an SVG or a
clip, which are served as published — sandboxed by a response header.
