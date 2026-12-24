/**
 * Storefront · application/content-for-header.ts
 * What the platform injects into every theme's `<head>`.
 *
 * This file used to open by asserting that "a theme's layout does not write a
 * `<title>` tag — the reference theme's does not". That was measured wrong. The
 * reference theme writes its title, its description, its Open Graph tags and
 * its JSON-LD, in `snippets/head.liquid` and `snippets/social-meta.liquid`, and
 * so does every theme built for the product we are compatible with. The result
 * was two `<title>` tags, two `og:title`, two descriptions and two JSON-LD
 * blocks on every page — which search engines treat as conflicting markup
 * exactly as they treat two canonicals.
 *
 * That case had already been found here for the canonical link alone, and the
 * comment explaining it is still below. The same reasoning applies to all of
 * it, so the division is now stated once and applies to everything: **the
 * platform provides the DATA, the theme emits the TAGS.** `page_title`,
 * `canonical_url`, `page_description` and the drops are ours to get right; what
 * ends up in the head is the theme's to decide.
 *
 * Which leaves `content_for_header` emitting nothing — and that is the honest
 * answer rather than an empty gesture. A page must still have a title, so
 * `withTitleFallback` supplies one only when the finished document has none. It
 * looks at what was actually rendered rather than guessing beforehand, which is
 * the only way to be right for a complete theme and a bare one at the same
 * time.
 * Layer: application.
 */

import { stripTags } from '@deservefirst/contracts';


import { escapeHtml } from '../engine';
import { partsOf } from '../domain/page-parts';
import { renderThemeGlobal, type ThemeGlobalFacts } from '../domain/theme-global';

export interface HeaderInput {
  /** The document title, already decided per page type. */
  readonly title: string;
  readonly description?: string | null;
  /** Absolute canonical URL for this page. */
  readonly canonical: string;
  readonly shopName: string;
  /** Social preview image. */
  readonly image?: string | null;
  /** JSON-LD objects, built by `structured-data.ts`. */
  readonly structuredData?: readonly Record<string, unknown>[];
  readonly locale?: string;
  /**
   * Every language this page exists in (**B52-005**).
   *
   * The one exception to "the theme emits the tags", and the exception has a
   * reason rather than an excuse: no theme in this compatibility family emits
   * `hreflang` alternates, because until this batch no platform in it could
   * tell a theme what the alternatives were. There is therefore nothing to
   * duplicate — unlike `<title>` and `canonical`, where the theme's own tag was
   * already there and ours made two.
   *
   * Empty for a store publishing in one language, which is most of them, and
   * empty means nothing is emitted at all.
   */
  readonly alternates?: readonly { readonly hreflang: string; readonly href: string }[];
  /** `product`, `article`, or the default `website`. */
  readonly openGraphType?: string;
  /**
   * The window global a theme written elsewhere expects, when one is declared.
   *
   * Absent means none is emitted — `config/theme-compat.json` is the switch.
   */
  readonly themeGlobal?: {
    readonly declared: { readonly name: string; readonly answers: readonly string[] } | null;
    readonly facts: ThemeGlobalFacts;
    readonly nonce?: string | null;
  };
}

/**
 * What `{{ content_for_header }}` renders: nothing.
 *
 * Kept as a function rather than deleted, because every theme writes the tag
 * and this is where the platform's own additions belong when it has any — an
 * analytics snippet, a consent banner, the things a merchant enables in
 * settings rather than in a theme. None exist yet, and inventing head tags to
 * fill the gap is precisely what produced the duplicates.
 *
 * The original reasoning about canonicals, which is what generalised:
 * themes emit their own from the `canonical_url` global — the reference theme's
 * head does exactly that — so emitting one here too put TWO canonical links on
 * every page, which is worse than none, because a crawler seeing conflicting
 * canonicals ignores both.
 */
export function renderContentForHeader(input: HeaderInput): string {
  /**
   * The alternates, when there are any (**B52-005**).
   *
   * Escaped like anything else that reaches markup: a locale tag comes from the
   * store's own list and a URL from a handle, and "it cannot contain a quote"
   * is exactly the assumption that stops being true later.
   */
  const alternates = (input.alternates ?? [])
    .map(
      (link) =>
        `<link rel="alternate" hreflang="${escapeHtml(link.hreflang)}" href="${escapeHtml(link.href)}">`,
    )
    .join('');

  const global = input.themeGlobal;
  if (!global) return alternates;

  return alternates + renderThemeGlobal(global.declared, global.facts, global.nonce);
}

/**
 * A `<title>` for a document that has none.
 *
 * Applied to the FINISHED page, because that is the only place the question can
 * be answered honestly: a theme either wrote one or it did not, and no amount
 * of inspecting the theme beforehand is as reliable as looking at what came
 * out.
 *
 * Returns the html untouched when a title is already there — the case for every
 * real theme — so this costs one regular expression per render and changes
 * nothing, until somebody installs a theme that forgot.
 */
export function withTitleFallback(html: string, title: string, shopName: string): string {
  // `<title` followed by `>` or whitespace. Matching the bare word would find
  // `og:title` and conclude that a theme with no title had one.
  if (/<title[\s>]/i.test(html)) return html;

  const full = title.trim() === '' || title === shopName ? shopName : `${title} – ${shopName}`;
  const tag = `<title>${escapeHtml(full)}</title>`;

  /**
   * Inserted after `<head>`, or at the very start when there is no head either.
   *
   * A theme with no `<head>` is beyond helping, but putting the title first is
   * still better than dropping it: browsers recover, and a title in an odd
   * place is read while a missing one is not.
   */
  const head = html.search(/<head/i);
  const at = head === -1 ? 0 : html.indexOf('>', head) + 1;
  if (at === 0) return tag + html;

  return html.slice(0, at) + tag + html.slice(at);
}

/**
 * Themes also write `https:` before the address, where it is expected to begin
 * with a host. In the page that leaves only the path, which is right for every
 * reader; a browser on plain http takes `https:/assets/x` for a host `assets`.
 */
const SCHEMED = /([?&;][\w-]{1,40}=)?https?:(\\?\/(?:assets|files|platform)\\?\/)/gi;

/**
 * Our own files named in full where they are read outside the page.
 *
 * A browser finds `/files/x.jpg` by itself. Whoever makes a card for a shared
 * link, or reads the structured data, has only the text.
 */
export function withWholeAddresses(html: string, origin: string): string {
  let out = '';
  let at = 0;
  // Handed to another site in a link, as a picture to share is, it needs its host.
  const inPage = (text: string): string =>
    text.replace(SCHEMED, (_all, given: string | undefined, path: string) => (given ? `${given}${origin}${path}` : path));
  for (const { kind, from, to } of partsOf(html)) {
    if (kind === 'link') continue;
    const part = html.slice(from, to).replace(SCHEMED, (_all, given: string | undefined, path: string) => `${given ?? ''}${origin}${path}`);
    out += inPage(html.slice(at, from)) + part.replace(/(["'])(\\?\/(?:assets|files|platform)\\?\/)/g, (_all, quote: string, path: string) =>
      `${quote}${origin}${path}`);
    at = to;
  }
  return out + inPage(html.slice(at));
}

/**
 * Trims a description to what a search result will actually show.
 *
 * Unused while the platform emits no description of its own, and kept because
 * it is the correct rule and the settings-driven head tags will want it: 160
 * characters is where Google truncates, and a longer description is cut
 * mid-sentence rather than penalised — so cutting it deliberately, at a word
 * boundary, is the difference between a readable snippet and one ending in
 * "the produ".
 */
export function summarise(text: string, limit = 160): string {
  const clean = stripTags(text, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
