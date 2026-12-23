/**
 * Storefront · domain/locale-path.ts
 * Which language a shopper asked for, read from the URL.
 *
 * **B52-005.** Batch 52 made a product translatable and gave a merchant a
 * screen to translate it in; nothing on the storefront could ask for the
 * result. `context.locale` was the literal `'en'` in all six places the handler
 * built a render context, so `resolveTranslation` — which core has carried
 * since the toolkit was written — had no caller outside its own test.
 *
 * The selection model is a path prefix, because that is the only one of the
 * three candidates a merchant gets for free:
 *
 *   · **A subdomain or a separate domain** means the merchant buying and
 *     verifying `fr.shop.example`, and it splits cookies and sessions.
 *   · **A cookie or an Accept-Language header** gives one URL several pages,
 *     which is the opposite of what §37.6 asks of this platform and makes the
 *     French page unlinkable and unindexable.
 *   · **A path prefix** — `/fr-ca/products/linen-shirt` — is one URL per page
 *     per language, shareable, indexable, and it costs the merchant nothing.
 *
 * Two rules keep it honest, and both are about there being ONE address for one
 * page. The default language is served WITHOUT a prefix and its prefixed form
 * redirects onto the bare path, so a store's English catalogue does not
 * silently acquire a second indexable copy at `/en-us/…`. And the prefix is
 * lowercase — `/fr-ca`, not `/fr-CA` — so the same page cannot be reached by
 * two spellings.
 *
 * A first segment that is not one of THIS store's published languages is left
 * alone rather than refused: it is far more likely to be a page handle than a
 * language, and stealing it would 404 a page that exists. That also means this
 * introduces no new merchant-visible refusal (§4.9.4).
 * Layer: domain (pure).
 */

import { normalizeLocale } from '../../core/entity-toolkit/translations';
import { asSent } from './redirects';

export interface LocaleRoute {
  /** The language this request is in, normalised — `fr-CA`, `en-US`. */
  readonly locale: string;
  /** `/fr-ca` for a translated page, `''` for the store's own language. */
  readonly prefix: string;
  /** The path with the language taken off, which is what routing sees. */
  readonly path: string;
  /**
   * Where this URL should have been asked for, when it was asked for wrongly.
   *
   * Non-null for the default language's own prefix and for a prefix in the
   * wrong case — both are the same page reachable at a second address.
   */
  readonly redirectTo: string | null;
}

export interface StoreLanguages {
  /** Every language the store publishes in, its default first. */
  readonly locales: readonly string[];
  readonly defaultLocale: string;
}

/**
 * Anything that could be a language tag: `fr`, `fr-CA`, `zh-Hant`.
 *
 * Deliberately loose, because it decides only whether the segment is worth
 * COMPARING to the store's list — the list itself is the authority.
 */
const LOOKS_LIKE_A_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

/** `/fr-ca` — the one spelling a prefix has. */
export function localePrefixOf(locale: string): string {
  return `/${normalizeLocale(locale).toLowerCase()}`;
}

/**
 * Splits a request path into the language it asks for and the path underneath.
 *
 * Called before routing, before redirects and before the sitemap, so everything
 * downstream sees the path it was written for and no rule has to learn that
 * languages exist.
 */
export function resolveLocalePath(path: string, store: StoreLanguages): LocaleRoute {
  const defaultLocale = normalizeLocale(store.defaultLocale);
  const bare: LocaleRoute = { locale: defaultLocale, prefix: '', path, redirectTo: null };

  const match = /^\/([^/?#]+)(\/.*)?$/.exec(path);
  const segment = match?.[1];
  if (!segment || !LOOKS_LIKE_A_TAG.test(segment)) return bare;

  const rest = match?.[2] ?? '/';
  const wanted = normalizeLocale(segment);

  /**
   * The default language has no prefix, and asking for it by name is a
   * redirect rather than a second copy of the shop.
   */
  if (wanted === defaultLocale) {
    return { ...bare, path: rest, redirectTo: rest };
  }

  const published = store.locales
    .map(normalizeLocale)
    .find((locale) => locale === wanted);
  if (!published) return bare;

  const prefix = localePrefixOf(published);
  return {
    locale: published,
    prefix,
    path: rest,
    // `/fr-CA/…` is the same page as `/fr-ca/…`; one of them is the address.
    redirectTo: segment === segment.toLowerCase() ? null : `${prefix}${rest}`,
  };
}

/** The same page in another language — what a switcher and `hreflang` link to. */
export function localeUrlFor(path: string, locale: string, store: StoreLanguages): string {
  const target = normalizeLocale(locale);
  const bare = path === '' ? '/' : path;
  return target === normalizeLocale(store.defaultLocale) ? bare : `${localePrefixOf(target)}${bare}`;
}

/**
 * Every language this page exists in, for `<link rel="alternate" hreflang>`.
 *
 * Search engines are told about the alternatives rather than left to find them,
 * which is what stops the French page being read as a thin copy of the English
 * one. `x-default` points at the store's own language — the answer for a reader
 * whose language the store does not publish in.
 */
export function alternateLocaleLinks(
  path: string,
  store: StoreLanguages,
  origin: string,
  /**
   * The path this page has IN a given language (**B57-004**).
   *
   * A translated handle means the French page is not the English path with a
   * prefix — it is `/fr-ca/products/chemise-en-lin` beside
   * `/products/linen-shirt`. An alternate pointing at a URL that 404s is worse
   * than no alternate at all, so the caller that knows the handles supplies
   * them and everything else keeps the one path it has.
   */
  pathFor: (locale: string) => string = () => path,
): readonly { readonly hreflang: string; readonly href: string }[] {
  const links = store.locales.map((locale) => ({
    hreflang: normalizeLocale(locale),
    href: asSent(`${origin}${localeUrlFor(pathFor(locale), locale, store)}`),
  }));

  return links.length > 1
    ? [
        ...links,
        {
          hreflang: 'x-default',
          href: asSent(`${origin}${localeUrlFor(pathFor(store.defaultLocale), store.defaultLocale, store)}`),
        },
      ]
    : [];
}
