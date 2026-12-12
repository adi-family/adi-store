// What the repository host says about a pinned commit — the facts a manifest does not carry
// and a reader checks before installing: that the commit exists, when it was made, how big the
// checkout is, and what licence file sits in it.
//
// Recorded by `scripts/refresh.ts` into `data/facts.json`, keyed by `<slug>@<commit>`. A pin is
// immutable, so a fact about one never changes: it is looked up once and committed, and every
// build after that reads the file rather than the network. A pin with no entry is simply
// unknown — the page leaves those rows out rather than guessing.

export interface Facts {
  /** The host returned this exact commit from this repository. The page's "Verified" means this and nothing more. */
  checked: true;
  /** When the pinned commit was made, ISO 8601. */
  committed?: string;
  /** Files in the tree at the pin, and their total size in bytes — what a clone checks out. */
  files?: number;
  bytes?: number;
  /** The SPDX id of the licence file at the pin, as the host detected it. */
  license?: string;
}

export type FactBook = Record<string, Facts>;
