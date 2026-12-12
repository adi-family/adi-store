// The questions every item's page answers, after the publisher's own.
//
// rule: an answer here is true of every item by construction — it restates how the marketplace
//       works, with the item's name in it. Nothing about what an item *does*: that is its
//       publisher's to say, in `faq`, and their questions come first. No answer about removing
//       an install: it differs by how the repository is laid out, which a manifest does not say.
//
// WHAT AN INSTALL STARTS is stated from the code, not from the docs, because the two disagree.
// Since mono c3b86f0d (2026-10-29) an install starts what it lands unless told otherwise — a
// legacy app's servers come up and a bundle's hive services go live (`bundle::install`,
// `start_it`; `adi-mono marketplace install --help`, `--no-start`). mono › apps/docs
// marketplace.mdx still says "everything lands inert", which was true before that commit. What
// has not changed: a trigger lands switched off, and an agent, a tool or a backend is files
// that nothing calls.
import { PRICING_URL } from '../site';
import { address, carries, license, parts, shortCommit, type Bundle, type Question } from './manifest';

/**
 * What an install sets going, for the kinds this bundle actually carries. Inline Markdown.
 *
 * A bundle that previews no elements gets the sentence about starting too: with nothing to go
 * by, the page says the thing that is true of the bundles that do start something.
 */
export function arrival(bundle: Bundle): string {
  const out: string[] = [];
  const unknown = parts(bundle).length === 0;
  if (unknown || carries(bundle, 'dashboard') || carries(bundle, 'service')) {
    out.push(
      'By default an install also starts what it lands — an app\'s servers, a hive service — so it is usable straight away. ' +
        'From a terminal, `--no-start` leaves everything inert until you start it.',
    );
  }
  if (carries(bundle, 'trigger')) out.push('A trigger lands switched off, whatever the repository says.');
  if ((['agent', 'tool', 'llm', 'embedding', 'mcp'] as const).some((kind) => carries(bundle, kind))) {
    out.push('An agent, a tool or a backend is only files until something you run calls it.');
  }
  return out.join(' ');
}

/** The publisher's questions, then the Store's. */
export function questions(bundle: Bundle): Question[] {
  const own = (bundle.faq ?? []).map(({ q, a }) => ({ q: q.trim(), a: a.trim() }));
  const name = bundle.name.trim();
  const where = address(bundle);
  const terms = license(bundle);
  const version = bundle.version?.trim();

  const store: Question[] = [
    {
      q: `Is ${name} free?`,
      a:
        'The marketplace charges nothing and has no checkout: installing is a git clone.' +
        (terms ? ` ${name} itself is published under ${terms}.` : '') +
        ' It runs on ADI, which is free for personal, educational, research and non-commercial use by one person on ' +
        `their own machine; commercial use by a business needs a commercial licence — see [pricing](${PRICING_URL}).`,
    },
    {
      q: 'Do I need an account, and where does it run?',
      a: `No account. Nothing is hosted here: ${name} is cloned onto your own machine and runs there, inside your own ADI.`,
    },
    {
      q: `What does installing ${name} start?`,
      a: ['Installing clones the repository at the pinned commit; every file of it can be read first.', arrival(bundle)]
        .filter(Boolean)
        .join(' '),
    },
    {
      q: 'Which version do I get?',
      a:
        `${version ? `Version ${version}, at commit` : 'Commit'} \`${shortCommit(bundle.commit)}\`. ` +
        'Installing clones exactly that commit, so what you read on this page is what arrives. A later push to the ' +
        'repository changes nothing on your machine until you update.',
    },
    {
      q: `How do I update ${name}?`,
      a:
        `Run \`adi-mono marketplace sync\`, then \`adi-mono marketplace update ${where}\` — with \`--project <name>\` ` +
        'when it was installed into a project. An update is a fast-forward onto the newly published commit: ' +
        'anything you edited yourself is left alone and reported, not overwritten.',
    },
  ];

  return [...own, ...store];
}
