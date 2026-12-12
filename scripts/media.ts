// Turn every picture the manifest names into a file of this site. Runs before `astro dev` and
// `astro build` (package.json), and writes two things, both derived and neither committed:
//
//   public/media/<hash>[-<variant>].<ext>   the files, named by content so they cache forever
//   src/store/media.gen.json                which address became which file, for the pages
//
// Why at all is in src/store/assets.ts. What matters here:
//
// A FILE IS PUBLISHED ONLY IF ITS BYTES SAY WHAT IT IS. The type comes from the file's own first
// bytes, never from its name or the host's Content-Type, and anything unrecognised stops the
// build. Raster pictures are decoded and re-encoded, so what is served is this build's own
// output; an SVG and a clip are served as published, which is why public/_headers sandboxes the
// whole directory.
//
// FETCHED ONCE. An address that names the pinned commit cannot change, so its bytes are kept in
// .cache/media and its encoded files are reused while they exist. Anything else is fetched again
// on every build.

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { mediaKey, wanted, type Asset, type AssetBook, type Wanted } from '../src/store/assets';
import { parse } from '../src/store/manifest';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public/media');
const CACHE = path.join(ROOT, '.cache/media');
const INDEX = path.join(CACHE, 'index.json');
const GEN = path.join(ROOT, 'src/store/media.gen.json');

/** Part of every file name. Raise it when an encoding below changes, so no cached URL ever serves different bytes. */
const PIPELINE = 1;

const ICON_PX = 256;
const SHOT_PX = 1600;
const THUMB_PX = 480;
const OG_PX = 1200;
const MAX_BYTES = 64 * 1024 * 1024;

type Format = 'png' | 'jpg' | 'gif' | 'webp' | 'avif' | 'svg' | 'mp4' | 'mov' | 'webm';

/** What the bytes are, read off the bytes. */
function sniff(bytes: Buffer): Format | undefined {
  const ascii = (from: number, to: number) => bytes.subarray(from, to).toString('latin1');
  if (bytes.length < 12) return undefined;
  if (bytes.readUInt32BE(0) === 0x89504e47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (bytes.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    return brand === 'qt  ' ? 'mov' : 'mp4';
  }
  const head = bytes.subarray(0, 2048).toString('utf8').replace(/^﻿/, '').trimStart();
  if (head.startsWith('<svg') || (/^<(\?xml|!--|!DOCTYPE)/i.test(head) && head.includes('<svg'))) return 'svg';
  return undefined;
}

/** A `data:` URI's payload. Percent-escapes are decoded one at a time, so a stray `%` in an inline SVG stays a `%`. */
function inline(url: string): Buffer {
  const comma = url.indexOf(',');
  if (comma === -1) throw new Error('a data: URI with no payload');
  const meta = url.slice('data:'.length, comma);
  const payload = url.slice(comma + 1);
  if (/;base64$/i.test(meta)) return Buffer.from(payload, 'base64');
  const bytes: number[] = [];
  for (let i = 0; i < payload.length; i += 1) {
    const hex = payload[i] === '%' ? payload.slice(i + 1, i + 3) : '';
    if (/^[0-9a-fA-F]{2}$/.test(hex)) {
      bytes.push(Number.parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(...Buffer.from(payload[i] ?? '', 'utf8'));
    }
  }
  return Buffer.from(bytes);
}

async function download(url: string): Promise<Buffer> {
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > MAX_BYTES) throw new Error(`is ${bytes.length} bytes, over the ${MAX_BYTES} this build accepts`);
      return bytes;
    } catch (error) {
      last = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
    }
  }
  throw new Error(`${url} ${(last as Error).message}`);
}

async function source(want: Wanted): Promise<Buffer> {
  if (want.url.startsWith('data:')) return inline(want.url);
  const kept = path.join(CACHE, 'src', createHash('sha256').update(want.url).digest('hex'));
  if (want.immutable && existsSync(kept)) return readFile(kept);
  const bytes = await download(want.url);
  if (want.immutable) {
    await mkdir(path.dirname(kept), { recursive: true });
    await writeFile(kept, bytes);
  }
  return bytes;
}

/** Every file this run put in, or found in, public/media. Anything else there is left over and removed. */
const used = new Set<string>();

async function emit(name: string, make: () => Promise<Buffer> | Buffer): Promise<string> {
  used.add(name);
  const file = path.join(OUT, name);
  if (!existsSync(file)) await writeFile(file, await make());
  return `/media/${name}`;
}

async function produce(want: Wanted): Promise<Asset> {
  const bytes = await source(want);
  const format = sniff(bytes);
  if (!format) throw new Error(`${want.url.slice(0, 96)} is not a picture or a clip this build recognises`);
  const id = createHash('sha256').update(bytes).update(`|${PIPELINE}|${want.role}`).digest('hex').slice(0, 16);

  if (format === 'mp4' || format === 'mov' || format === 'webm') {
    return { kind: 'video', src: await emit(`${id}.${format}`, () => bytes) };
  }

  if (format === 'svg' || format === 'gif') {
    // Served as published: re-encoding would flatten a vector, or drop a GIF's frames.
    const meta = await sharp(bytes).metadata().catch(() => undefined);
    const src = await emit(`${id}.${format}`, () => bytes);
    return { kind: format === 'svg' ? 'vector' : 'image', src, width: meta?.width, height: meta?.height, thumb: src };
  }

  // `rotate()` with no argument applies the camera's orientation tag, then drops it.
  const upright = sharp(bytes).rotate();
  const fit = (px: number) => upright.clone().resize({ width: px, height: want.role === 'icon' ? px : undefined, fit: 'inside', withoutEnlargement: true });

  if (want.role === 'icon') {
    const { data, info } = await fit(ICON_PX).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    return { kind: 'image', src: await emit(`${id}.webp`, () => data), width: info.width, height: info.height };
  }

  const { data, info } = await fit(SHOT_PX).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const asset: Asset = {
    kind: 'image',
    src: await emit(`${id}.webp`, () => data),
    width: info.width,
    height: info.height,
    thumb: await emit(`${id}-${THUMB_PX}.webp`, () => fit(THUMB_PX).webp({ quality: 72 }).toBuffer()),
  };
  if (want.og) {
    // Flattened onto white: a JPEG has no alpha, and a transparent corner would arrive black.
    const card = await fit(OG_PX).flatten({ background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    asset.og = { src: await emit(`${id}-og.jpg`, () => card.data), width: card.info.width, height: card.info.height };
  }
  return asset;
}

/** The files an asset is made of, as names in public/media. */
function filesOf(asset: Asset): string[] {
  return [asset.src, asset.thumb, asset.og?.src].filter((src): src is string => Boolean(src)).map((src) => path.basename(src));
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

async function loadManifest() {
  // The same order of preference the pages use (src/store/data.ts): a local stand-in wins.
  for (const name of ['marketplace.local.json', 'marketplace.json']) {
    const file = path.join(ROOT, 'data', name);
    if (existsSync(file)) return parse(JSON.parse(await readFile(file, 'utf8')));
  }
  return { bundles: [] };
}

await mkdir(OUT, { recursive: true });
await mkdir(CACHE, { recursive: true });

const { bundles } = await loadManifest();
const remembered = await readJson<Record<string, { pipeline: number; og: boolean; asset: Asset }>>(INDEX, {});
const index: typeof remembered = {};
const book: AssetBook = {};
let made = 0;

const jobs = new Map<string, Wanted>();
for (const bundle of bundles) for (const want of wanted(bundle)) jobs.set(mediaKey(want.url, want.role), { ...want, og: want.og || (jobs.get(mediaKey(want.url, want.role))?.og ?? false) });

const queue = [...jobs.entries()];
async function worker(): Promise<void> {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [key, want] = next;
    const prior = remembered[key];
    const reusable =
      want.immutable &&
      prior?.pipeline === PIPELINE &&
      prior.og === want.og &&
      filesOf(prior.asset).every((name) => existsSync(path.join(OUT, name)));
    if (reusable && prior) {
      for (const name of filesOf(prior.asset)) used.add(name);
      book[key] = prior.asset;
    } else {
      book[key] = await produce(want);
      made += 1;
    }
    index[key] = { pipeline: PIPELINE, og: want.og, asset: book[key] };
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

let removed = 0;
for (const name of await readdir(OUT)) {
  if (used.has(name)) continue;
  await rm(path.join(OUT, name), { force: true });
  removed += 1;
}

const sorted = Object.fromEntries(Object.entries(book).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(GEN, `${JSON.stringify(sorted, null, 2)}\n`);
await writeFile(INDEX, JSON.stringify(index));
console.log(`media: ${jobs.size} pictures, ${made} made, ${jobs.size - made} reused, ${removed} stale files removed`);
