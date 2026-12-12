// A publisher's long form, parsed into blocks — never into a string of HTML.
//
// The same subset the control panel draws (mono › `adi_ui::Markdown`): headings, fenced code,
// lists, quotes, rules, GitHub-style tables, paragraphs, and inline `code` / `**strong**` /
// `*em*` / `[links](url)`. Total in the same way: no input is invalid, an unterminated fence runs
// to the end, and anything unrecognised stays text.
//
// **Why a tree and not HTML.** A readme is somebody else's text arriving in our build. Handing it
// back as a string would mean `set:html` on the page and escaping as the only thing between a
// publisher and this site's markup. Parsed into blocks, the page renders real elements and the
// text is text by construction — there is nothing to escape, and nothing an injection could be
// injected into.
//
// Tables are read the panel's way (`table_at`, `split_row`): a row of cells counts as a table only
// with a delimiter row under it that has as many columns, so `a | b` over a `---` stays a sentence
// above a rule.

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'strong'; children: Inline[] }
  | { kind: 'em'; children: Inline[] }
  | { kind: 'link'; href: string; children: Inline[] };

export type Block =
  | { kind: 'heading'; level: 2 | 3 | 4; children: Inline[] }
  | { kind: 'para'; children: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'quote'; children: Inline[] }
  | { kind: 'rule' }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][]; aligns: Align[] }
  | { kind: 'pre'; text: string };

/** Which way a column leans, as its delimiter row asked. `default` reads left, like the prose. */
export type Align = 'default' | 'left' | 'center' | 'right';

/**
 * A URL this page is willing to make live.
 *
 * Held to a list of schemes rather than a list of bad ones: `javascript:` in an href is the one
 * string in a readme that would become a capability. A relative path or a `#fragment` is not on
 * the list either — in a repository it points at a file or a heading beside the readme, and on
 * this site it would point at a page that does not exist. Anything refused is rendered as its
 * own text, which a reader can still read and copy.
 */
export function safeHref(url: string): string | undefined {
  const href = url.trim();
  const lower = href.toLowerCase();
  return ['https://', 'http://', 'mailto:'].some((scheme) => lower.startsWith(scheme) && lower.length > scheme.length)
    ? href
    : undefined;
}

const BULLET = /^[-*+] +(.*)$/;
const NUMBERED = /^\d+\. +(.*)$/;
const RULE = /^([-*_])\1{2,}$/;

/**
 * A row's cells: split on `|`, with `\|` kept as the literal pipe it escapes, and the empty cell an
 * optional leading or trailing `|` leaves behind dropped at each end.
 */
function splitRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  const text = line.trim();
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\\' && text[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (c === '|') {
      cells.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  if (cells.length > 0 && !(cells[0] ?? '').trim()) cells.shift();
  if (cells.length > 0 && !(cells[cells.length - 1] ?? '').trim()) cells.pop();
  return cells;
}

/** `| --- | :--: | ---: |` → one alignment per column, or undefined for anything else. */
function delimiter(line: string): Align[] | undefined {
  const cells = splitRow(line);
  if (cells.length === 0) return undefined;
  const aligns: Align[] = [];
  for (const raw of cells) {
    const cell = raw.trim();
    const rule = cell.replace(/^:+|:+$/g, '');
    if (!rule || !/^-+$/.test(rule)) return undefined;
    const [left, right] = [cell.startsWith(':'), cell.endsWith(':')];
    aligns.push(left && right ? 'center' : left ? 'left' : right ? 'right' : 'default');
  }
  return aligns;
}

/** The column alignments of a table starting at `lines[i]`, or undefined if one does not. */
function tableAt(lines: string[], i: number): Align[] | undefined {
  const line = lines[i] ?? '';
  const next = lines[i + 1];
  if (!line.includes('|') || next === undefined) return undefined;
  const aligns = delimiter(next);
  return aligns && aligns.length === splitRow(line).length ? aligns : undefined;
}

/**
 * Whether `lines[i]` carries on the paragraph or list item above it: it is not blank, and it does
 * not start a block of its own.
 */
function continues(lines: string[], i: number): boolean {
  const line = (lines[i] ?? '').trim();
  return !(
    !line ||
    line.startsWith('#') ||
    line.startsWith('```') ||
    line.startsWith('>') ||
    RULE.test(line.replace(/\s+/g, '')) ||
    BULLET.test(line) ||
    NUMBERED.test(line) ||
    tableAt(lines, i)
  );
}

export function blocks(source: string): Block[] {
  const lines = source.split('\n');
  const out: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = (lines[i] ?? '').trim();

    if (!line) {
      i += 1;
    } else if (line.startsWith('```')) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trimStart().startsWith('```')) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      i += 1; // past the closing fence, or already at the end
      out.push({ kind: 'pre', text: body.join('\n') });
    } else if (line.startsWith('#')) {
      const hashes = line.length - line.replace(/^#+/, '').length;
      // Shifted down one: the page already has an <h1> — the item's name — and a document that
      // brought its own would leave a page with two.
      const level = Math.min(Math.max(hashes + 1, 2), 4) as 2 | 3 | 4;
      out.push({ kind: 'heading', level, children: inline(line.slice(hashes).trim()) });
      i += 1;
    } else if (RULE.test(line.replace(/\s+/g, ''))) {
      out.push({ kind: 'rule' });
      i += 1;
    } else if (line.startsWith('>')) {
      const text: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        text.push((lines[i] ?? '').trim().slice(1).trim());
        i += 1;
      }
      out.push({ kind: 'quote', children: inline(text.join(' ')) });
    } else if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = NUMBERED.test(line);
      const marker = ordered ? NUMBERED : BULLET;
      const items: Inline[][] = [];
      while (i < lines.length) {
        const match = marker.exec((lines[i] ?? '').trim());
        if (!match) break;
        const text = [(match[1] ?? '').trim()];
        i += 1;
        // A wrapped item: the lines under it that start nothing of their own are the rest of its
        // sentence. Every published readme is hard-wrapped, so without this a three-line bullet
        // is a bullet and two stray paragraphs.
        while (i < lines.length && continues(lines, i)) {
          text.push((lines[i] ?? '').trim());
          i += 1;
        }
        items.push(inline(text.join(' ')));
        // A blank line between two items of the same list is spacing, not the end of the list —
        // ending it there would restart a numbered list at 1.
        let next = i;
        while (next < lines.length && !(lines[next] ?? '').trim()) next += 1;
        if (next > i && marker.test((lines[next] ?? '').trim())) i = next;
      }
      out.push({ kind: 'list', ordered, items });
    } else if (tableAt(lines, i)) {
      const aligns = tableAt(lines, i) ?? [];
      const head = splitRow(line).map((cell) => inline(cell.trim()));
      i += 2; // the header and the delimiter row under it
      const rows: Inline[][][] = [];
      while (i < lines.length) {
        const row = (lines[i] ?? '').trim();
        if (!row || !row.includes('|')) break;
        rows.push(splitRow(row).map((cell) => inline(cell.trim())));
        i += 1;
      }
      out.push({ kind: 'table', head, rows, aligns });
    } else {
      const text: string[] = [line];
      i += 1;
      while (i < lines.length && continues(lines, i)) {
        text.push((lines[i] ?? '').trim());
        i += 1;
      }
      // Joined with a space, the way markdown joins them — not a line break.
      out.push({ kind: 'para', children: inline(text.join(' ')) });
    }
  }
  return out;
}

/** Inline markup, walked left to right. Whatever is not markup accumulates as text. */
export function inline(source: string): Inline[] {
  const out: Inline[] = [];
  let plain = '';
  let i = 0;

  const flush = () => {
    if (plain) out.push({ kind: 'text', text: plain });
    plain = '';
  };

  while (i < source.length) {
    const rest = source.slice(i);

    const code = rest.startsWith('`') ? rest.indexOf('`', 1) : -1;
    if (code > 0) {
      flush();
      out.push({ kind: 'code', text: rest.slice(1, code) });
      i += code + 1;
      continue;
    }

    // `end <= marker.length` covers both "no closing marker" (-1) and an empty pair (`**`),
    // neither of which is emphasis — they are characters somebody typed.
    const wrapped = (marker: string) => {
      if (!rest.startsWith(marker)) return undefined;
      const end = rest.indexOf(marker, marker.length);
      if (end <= marker.length) return undefined;
      return { text: rest.slice(marker.length, end), length: end + marker.length };
    };

    const strong = wrapped('**');
    if (strong) {
      flush();
      out.push({ kind: 'strong', children: inline(strong.text) });
      i += strong.length;
      continue;
    }

    const em = wrapped('*');
    if (em) {
      flush();
      out.push({ kind: 'em', children: inline(em.text) });
      i += em.length;
      continue;
    }

    const link = /^\[([^\]]*)\]\(([^)]*)\)/.exec(rest);
    if (link) {
      flush();
      const href = safeHref(link[2] ?? '');
      const children = inline(link[1] ?? '');
      // A target that did not survive leaves its label behind as ordinary text, which a reader
      // can still read and copy.
      if (href) out.push({ kind: 'link', href, children });
      else out.push(...children);
      i += link[0].length;
      continue;
    }

    plain += source[i];
    i += 1;
  }
  flush();
  return out;
}

/**
 * Inline markup read back as its words alone, for a place that takes text and nothing else —
 * the answer inside an item's FAQ structured data, where a backtick would be printed as one.
 */
export function plain(source: string): string {
  const words = (tokens: Inline[]): string =>
    tokens.map((token) => (token.kind === 'text' || token.kind === 'code' ? token.text : words(token.children))).join('');
  return words(inline(source)).replace(/\s+/g, ' ').trim();
}
