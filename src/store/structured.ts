// The pages as schema.org data: what an item is, where it sits, and the questions its page
// answers. Written into a page by components/Seo.astro.
//
// rule: nothing here that the page does not say. Every value is a field of the manifest entry,
//       a recorded fact about its pin, or a sentence the page prints. So: no aggregateRating or
//       review — the marketplace collects neither — and no operatingSystem: an item runs where
//       ADI runs, but whether *this* item does on all three is its publisher's to say, and the
//       manifest has no field for it. `GameApplication` only for an entry whose own keywords say
//       `game`.
import { HOME_URL, PRICING_URL, SITE_NAME, SITE_URL } from '../site';
import { asset, dated, type CategoryShelf, type Hub, type Shelf } from './data';
import {
  altText,
  categoryHref,
  categoryMeta,
  changelog,
  features,
  href,
  isVideo,
  keywords,
  license,
  metaDescription,
  publisher,
  type Bundle,
  type Question,
} from './manifest';
import { plain } from './markdown';

export interface Crumb {
  name: string;
  /** Absolute. The last crumb is the page itself and carries none. */
  url?: string;
}

/** A path of this site as the address a crawler is given. */
export function absolute(path: string): string {
  return new URL(path, `${SITE_URL}/`).href;
}

function breadcrumbs(crumbs: Crumb[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.name,
      ...(crumb.url && { item: crumb.url }),
    })),
  };
}

/** The gallery's stills as this site serves them, with what each shows. */
export function pictures(bundle: Bundle): { url: string; alt: string; card?: { src: string; width: number; height: number } }[] {
  return (bundle.gallery ?? []).flatMap((media, index) => {
    const still = asset(isVideo(media) ? media.poster : media.url, 'shot');
    if (!still || still.kind === 'video') return [];
    return [{ url: absolute(still.src), alt: altText(bundle, media, index), card: still.og }];
  });
}

/** The picture a share card shows: the first still, in the one format every card renderer reads. */
export function shareImage(bundle: Bundle): { url: string; alt: string; width: number; height: number } | undefined {
  const first = pictures(bundle).find((picture) => picture.card);
  if (!first?.card) return undefined;
  return { url: absolute(first.card.src), alt: first.alt, width: first.card.width, height: first.card.height };
}

/** One item's page: the software, its breadcrumb, and its questions. */
export function itemGraph(bundle: Bundle, crumbs: Crumb[], faq: Question[]) {
  const url = absolute(href(bundle));
  const shots = pictures(bundle);
  const who = publisher(bundle);
  const when = dated(bundle);
  const terms = license(bundle);
  const does = features(bundle);
  const version = bundle.version?.trim();
  const latest = changelog(bundle).find((release) => release.version === version);
  const tags = keywords(bundle);
  const appCategory = categoryMeta(bundle.category).schemaCategory;

  const software = {
    '@type': 'SoftwareApplication',
    '@id': `${url}#software`,
    name: bundle.name.trim(),
    description: bundle.description?.trim() || metaDescription(bundle),
    url,
    ...(appCategory && { applicationCategory: appCategory }),
    softwareRequirements: HOME_URL,
    ...(version && { softwareVersion: version }),
    ...(when && { dateModified: when }),
    ...(does.length > 0 && { featureList: does.map(plain) }),
    ...(latest && latest.notes.length > 0 && { releaseNotes: latest.notes.map(plain).join(' ') }),
    ...(shots.length > 0 && {
      image: shots[0]?.url,
      screenshot: shots.map((shot) => ({ '@type': 'ImageObject', url: shot.url, caption: shot.alt })),
    }),
    // A licence is a document here, so only one that is given as an address. `MIT` is printed on
    // the page and left out of this: guessing the URL of a name is how a wrong licence gets cited.
    ...(terms?.startsWith('https://') && { license: terms }),
    ...(who && { author: { '@type': 'Organization', name: who.name, ...(who.url && { url: who.url }) } }),
    ...(bundle.repo.startsWith('https://') && { sameAs: [bundle.repo.replace(/\.git$/, '')] }),
    ...(tags.length > 0 && { keywords: tags.join(', ') }),
    // The page's own answer to "is it free", as an Offer: the marketplace charges nothing, and
    // ADI's licence is ADI's — stated on its pricing page, which is where this points.
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      description: `The ${SITE_NAME} charges nothing: installing is a git clone. It runs on ADI, which has its own licence.`,
      url: PRICING_URL,
    },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      software,
      breadcrumbs(crumbs),
      ...(faq.length > 0
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${url}#questions`,
              mainEntity: faq.map(({ q, a }) => ({
                '@type': 'Question',
                name: q,
                acceptedAnswer: { '@type': 'Answer', text: plain(a) },
              })),
            },
          ]
        : []),
    ],
  };
}

/** A page that is a list of items: a tag's, a kind's, or the front page. */
export function listGraph(name: string, path: string, items: Bundle[], crumbs: Crumb[] = []) {
  const url = absolute(path);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: items.length,
          itemListElement: items.map((item, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: item.name.trim(),
            url: absolute(href(item)),
          })),
        },
      },
      ...(crumbs.length > 0 ? [breadcrumbs(crumbs)] : []),
    ],
  };
}

export const categoryGraph = (category: CategoryShelf, crumbs: Crumb[]) =>
  listGraph(`${SITE_NAME}: ${category.title}`, categoryHref(category.slug), category.items, crumbs);
export const hubGraph = (hub: Hub, crumbs: Crumb[]) => listGraph(`${SITE_NAME}: ${hub.word}`, `/tag/${hub.slug}/`, hub.items, crumbs);
export const shelfGraph = (shelf: Shelf, crumbs: Crumb[]) =>
  listGraph(`${SITE_NAME}: ${shelf.title}`, `/kind/${shelf.slug}/`, shelf.items, crumbs);
