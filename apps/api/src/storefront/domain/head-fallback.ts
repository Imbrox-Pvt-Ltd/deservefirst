/**
 * Storefront · domain/head-fallback.ts
 * The search and sharing tags a finished page is missing.
 *
 * The division stands: the platform provides the DATA, the theme emits the
 * TAGS. A complete theme writes its own description, canonical, sharing tags
 * and structured data, and a second copy of any of them is conflicting markup.
 * A plain theme writes none, and its posts were shared as a bare link.
 *
 * So this looks at the document that was actually rendered and adds each tag
 * only when that document has none — per tag, not all or nothing, because a
 * theme that writes `og:title` and forgets `og:image` is the ordinary case.
 * Comments are ignored when looking: a commented-out tag is not a tag.
 * Layer: domain (pure).
 */

import { jsonLdScript } from './structured-data';

export interface HeadFacts {
  readonly title: string;
  readonly description: string;
  readonly canonical: string;
  readonly shopName: string;
  readonly image?: string | null;
  readonly openGraphType: 'website' | 'article';
  readonly publishedAt?: string | null;
  readonly updatedAt?: string | null;
  readonly noIndex?: boolean;
  readonly noFollow?: boolean;
  readonly feed?: { readonly title: string; readonly href: string } | null;
  readonly structuredData?: readonly Record<string, unknown>[];
}

/** Types that describe the same thing, so a theme's one counts as ours. */
const SAME_THING: Readonly<Record<string, readonly string[]>> = {
  BlogPosting: ['Article', 'BlogPosting', 'NewsArticle'],
  Blog: ['Blog', 'CollectionPage'],
  WebPage: ['WebPage', 'AboutPage', 'ContactPage', 'FAQPage'],
};

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The value of one attribute on one tag, however it was quoted. */
function attribute(tag: string, name: string): string | null {
  // pattern-from: an attribute name written in this file.
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
}

function described(html: string): ReadonlySet<string> {
  const types = new Set<string>();
  for (const script of html.matchAll(
    // slow-pattern: a page we rendered, at most LARGEST_PAGE, on a render thread that is stopped when it takes too long.
    /<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    // Read as text, not parsed: a theme's block with a trailing comma is still
    // the theme describing this page, and adding ours would still be a second.
    // slow-pattern: a page we rendered, at most LARGEST_PAGE, on a render thread that is stopped when it takes too long.
    for (const type of (script[1] ?? '').matchAll(/"@type"\s*:\s*\[?\s*"([^"]+)"/g)) {
      types.add(type[1] as string);
    }
  }
  for (const item of html.matchAll(/itemtype\s*=\s*["']https?:\/\/schema\.org\/([A-Za-z]+)/gi)) {
    types.add(item[1] as string);
  }
  return types;
}

export function withHeadFallbacks(html: string, facts: HeadFacts): string {
  const close = /<\/head\s*>/i.exec(html);
  // No head to add to. Inventing one would be repairing the theme's markup.
  if (!close) return html;

  // slow-pattern: a page we rendered, at most LARGEST_PAGE, on a render thread that is stopped when it takes too long.
  const visible = html.replace(/<!--[\s\S]*?-->/g, '');
  const head = visible.slice(0, visible.search(/<\/head\s*>/i));

  const metas = new Set<string>();
  const links = new Set<string>();
  // slow-pattern: a page we rendered, at most LARGEST_PAGE, on a render thread that is stopped when it takes too long.
  for (const [tag] of head.matchAll(/<(?:meta|link)\b[^>]*>/gi)) {
    if (/^<meta/i.test(tag)) {
      const name = attribute(tag, 'property') ?? attribute(tag, 'name');
      // `content=""` says nothing, so it does not count as having said it.
      if (name && (attribute(tag, 'content') ?? '').trim() !== '') metas.add(name.toLowerCase());
    } else {
      const rel = (attribute(tag, 'rel') ?? '').toLowerCase();
      links.add(rel === 'alternate' ? `alternate:${attribute(tag, 'type') ?? ''}` : rel);
    }
  }

  const out: string[] = [];
  const meta = (key: 'name' | 'property', name: string, value: string | null | undefined) => {
    if (!value || metas.has(name)) return;
    out.push(`<meta ${key}="${name}" content="${escapeAttribute(value)}">`);
  };

  meta('name', 'description', facts.description);
  if (facts.noIndex || facts.noFollow) {
    meta(
      'name',
      'robots',
      `${facts.noIndex ? 'noindex' : 'index'}, ${facts.noFollow ? 'nofollow' : 'follow'}`,
    );
  }
  if (!links.has('canonical')) {
    out.push(`<link rel="canonical" href="${escapeAttribute(facts.canonical)}">`);
  }
  if (facts.feed && !links.has('alternate:application/atom+xml')) {
    out.push(
      `<link rel="alternate" type="application/atom+xml" title="${escapeAttribute(facts.feed.title)}" ` +
        `href="${escapeAttribute(facts.feed.href)}">`,
    );
  }

  meta('property', 'og:site_name', facts.shopName);
  meta('property', 'og:url', facts.canonical);
  meta('property', 'og:title', facts.title);
  meta('property', 'og:type', facts.openGraphType);
  meta('property', 'og:description', facts.description);
  meta('property', 'og:image', facts.image);
  if (facts.openGraphType === 'article') {
    meta('property', 'article:published_time', facts.publishedAt);
    meta('property', 'article:modified_time', facts.updatedAt);
  }
  meta('name', 'twitter:card', facts.image ? 'summary_large_image' : 'summary');
  meta('name', 'twitter:title', facts.title);
  meta('name', 'twitter:description', facts.description);
  meta('name', 'twitter:image', facts.image);

  const present = described(visible);
  for (const data of facts.structuredData ?? []) {
    const type = String(data['@type']);
    if ((SAME_THING[type] ?? [type]).some((name) => present.has(name))) continue;
    out.push(jsonLdScript(data));
  }

  if (out.length === 0) return html;
  return `${html.slice(0, close.index)}${out.join('\n')}\n${html.slice(close.index)}`;
}
