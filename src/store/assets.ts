// The pictures a manifest names, as files of this site. Pure, and shared by the script that
// makes the files (scripts/media.ts) and the pages that draw them (store/data.ts), so the two
// cannot disagree about which picture is which.
//
// A manifest gives a picture as an address on somebody else's host, or inline as a `data:` URI.
// Neither is what a static site wants to serve: the first is a request to a host the reader did
// not choose, cached for five minutes at best and gone the day the repository is; the second is
// a megabyte PNG carried inside the HTML. The build fetches each one once, re-encodes it at the
// sizes the pages draw, and names the result by its content — so every picture is a file on this
// site's own origin that can be cached forever.

import { createHash } from 'node:crypto';
import { isVideo, type Bundle } from './manifest';

/** How a picture is used, which decides the sizes it is made at. */
export type Role = 'icon' | 'shot';

export interface Asset {
  /** `vector` is an SVG, served as published; `image` was re-encoded; `video` is served as published. */
  kind: 'image' | 'vector' | 'video';
  src: string;
  width?: number;
  height?: number;
  /** A gallery picture at thumbnail width. */
  thumb?: string;
  /** The share image: a JPEG, because that is the one format every card renderer reads. */
  og?: { src: string; width: number; height: number };
}

export type AssetBook = Record<string, Asset>;

/** The key a picture is filed under: its address and its role, since one address may play both. */
export function mediaKey(url: string, role: Role): string {
  return `${createHash('sha256').update(url.trim()).digest('hex').slice(0, 32)}.${role}`;
}

export interface Wanted {
  url: string;
  role: Role;
  /** Whether a share image is cut from it: the first still of the gallery, and nothing else. */
  og: boolean;
  /** An address that names the pinned commit can never serve different bytes, so one fetch is enough for good. */
  immutable: boolean;
}

/** Every picture a bundle's pages draw. */
export function wanted(bundle: Bundle): Wanted[] {
  const out: Wanted[] = [];
  const push = (url: string | undefined, role: Role, og = false) => {
    const u = url?.trim();
    if (!u) return;
    out.push({ url: u, role, og, immutable: u.startsWith('data:') || u.toLowerCase().includes(bundle.commit) });
  };
  push(bundle.icon, 'icon');
  let shared = false;
  for (const media of bundle.gallery ?? []) {
    const still = isVideo(media) ? media.poster : media.url;
    const first = !shared && Boolean(still?.trim());
    if (isVideo(media)) {
      push(media.url, 'shot');
      push(media.poster, 'shot', first);
    } else {
      push(media.url, 'shot', first);
    }
    if (first) shared = true;
  }
  return out;
}
