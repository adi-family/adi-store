// A publisher's text arrives in our build. These are the shapes real readmes take — every
// published one is hard-wrapped — and the one string that must never become a capability.
import { describe, expect, test } from 'bun:test';
import { blocks, inline, plain, safeHref } from '../src/store/markdown';

describe('blocks', () => {
  test('a wrapped list item is one item', () => {
    const [list] = blocks('- first line of the item\n  and the rest of its sentence\n- second');
    expect(list).toMatchObject({ kind: 'list', ordered: false });
    expect(list?.kind === 'list' && list.items.map((item) => plain(item.map((t) => ('text' in t ? t.text : '')).join('')))).toEqual([
      'first line of the item and the rest of its sentence',
      'second',
    ]);
  });

  test('a blank line between numbered items does not restart the list', () => {
    const out = blocks('1. one\n\n2. two\n\n3. three\n\nAfter.');
    expect(out.map((block) => block.kind)).toEqual(['list', 'para']);
    expect(out[0]?.kind === 'list' && out[0].items).toHaveLength(3);
  });

  test('a bullet list and a numbered list are two lists', () => {
    expect(blocks('- a\n1. b').map((block) => block.kind)).toEqual(['list', 'list']);
  });

  test('a wrapped paragraph is one paragraph, and stops at a heading', () => {
    expect(blocks('one\ntwo\n## Next\nthree').map((block) => block.kind)).toEqual(['para', 'heading', 'para']);
  });

  test('a heading is shifted down one: the page has its own h1', () => {
    expect(blocks('# Title')[0]).toMatchObject({ kind: 'heading', level: 2 });
    expect(blocks('##### Deep')[0]).toMatchObject({ kind: 'heading', level: 4 });
  });

  test('a row of cells is a table only with a delimiter row of the same width under it', () => {
    expect(blocks('| a | b |\n| --- | ---: |\n| 1 | 2 |')[0]).toMatchObject({ kind: 'table', aligns: ['default', 'right'] });
    expect(blocks('a | b\n---')[0]?.kind).toBe('para');
  });

  test('an unterminated fence runs to the end rather than failing', () => {
    expect(blocks('```\ncode\nmore')[0]).toEqual({ kind: 'pre', text: 'code\nmore' });
  });
});

describe('inline', () => {
  test('markup inside code is text', () => {
    expect(inline('`**not bold**`')).toEqual([{ kind: 'code', text: '**not bold**' }]);
  });

  test('a link with a scheme this site will not make live keeps its label as text', () => {
    expect(inline('[click](javascript:alert(1))')[0]).toEqual({ kind: 'text', text: 'click' });
  });

  test('plain reads markup back as its words', () => {
    expect(plain('Run `adi-mono sync`, then **wait** for [it](https://example.com).')).toBe('Run adi-mono sync, then wait for it.');
  });
});

describe('safeHref', () => {
  test.each(['https://example.com/a', 'http://example.com', 'mailto:someone@example.com'])('keeps %s', (url) => {
    expect(safeHref(url)).toBe(url);
  });

  test.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>', './docs/guide.md', '/etc', '#usage', 'https://', ''])(
    'refuses %s',
    (url) => {
      expect(safeHref(url)).toBeUndefined();
    },
  );
});
