/**
 * Storefront · application/surface-data.ts
 * A store's data with the areas it does not have answered as empty.
 *
 * One decorator at the top of the request rather than a check in every reader:
 * drops, sections, search and the sitemap all read through `StorefrontData`, so
 * emptying it here is what makes `all_products`, `shop.products_count` and
 * `cart` safe without any of them learning that modules exist.
 *
 * The source is never asked about a missing area. A store may be running on an
 * install where the module was not loaded at all, and then its tables are not
 * there to be read.
 * Layer: application.
 */

import type { SearchKind, StorefrontData } from '../api/storefront-ports';
import { surfaceKey, servesSitemapKind, type StorefrontSurface } from '../domain';

const none = async (): Promise<null> => null;
const noHandles = async (): Promise<Readonly<Record<string, string>>> => ({});

/** What a store without a catalogue answers. */
const NO_CATALOG: Partial<StorefrontData> = {
  productByHandle: none,
  productByTranslatedHandle: none,
  handlesOfProduct: noHandles,
  collectionByHandle: none,
  collectionByTranslatedHandle: none,
  handlesOfCollection: noHandles,
  allCollections: async () => [],
  translationsOfProducts: async () => [],
  variantsOfProduct: () => [],
  imagesOfProduct: () => [],
  productsOfCollection: () => [],
  productCountOfCollection: () => 0,
  productCount: () => 0,
  collectionCount: () => 0,
  productTypes: () => [],
  productVendors: () => [],
  collectionsOfProduct: () => [],
  productTypesOfCollection: () => [],
  productVendorsOfCollection: () => [],
  facetsOfCollection: async () => [],
  recommendedProducts: async () => [],
  availabilitiesOfVariant: () => [],
};

/** What a store without content answers. */
const NO_CONTENT: Partial<StorefrontData> = {
  pageByHandle: none,
  pageByTranslatedHandle: none,
  handlesOfPage: noHandles,
  blogByHandle: none,
  blogByTranslatedHandle: none,
  handlesOfBlog: noHandles,
  articleByHandle: none,
  articleByTranslatedHandle: none,
  handlesOfArticle: noHandles,
  currentHandle: none,
  newestArticles: async () => [],
  allBlogs: async () => [],
  articlesOfBlog: () => [],
  articleCountOfBlog: () => 0,
  blogOfArticle: () => null,
  tagsOfBlog: () => [],
  tagsOfArticle: () => [],
  feedArticles: async () => [],
  adjacentArticles: async () => ({ previous: null, next: null }),
  policies: async () => ({}),
  policyByHandle: none,
  // A signed preview link outlives the module it was made in.
  savedContent: none,
  contentTypeAt: none,
  contentTypeNamed: none,
  entryAt: none,
  entryByTranslatedHandle: none,
  handlesOfEntry: noHandles,
  entriesOf: async () => ({ entries: [], total: 0 }),
  publishedEntries: async () => [],
  referencedPages: async () => [],
  referencedArticles: async () => [],
  referencedBlogs: async () => [],
  nextVisibleAt: none,
};

const NOTHING: StorefrontSurface = {
  content: false,
  catalog: false,
  cart: false,
  checkout: false,
  giftCards: false,
  accounts: false,
};

/**
 * A private store as its password page may see it: its name, and nothing it
 * publishes. A theme's password page may be drawn in a layout that lists menus,
 * posts or products, and hiding them here means no theme has to remember to.
 */
export function sealedFrom<T extends { readonly data: StorefrontData }>(
  store: T,
): T & { readonly surface: StorefrontSurface; readonly closed: true } {
  return { ...store, surface: NOTHING, data: dataForSurface(store.data, NOTHING), closed: true };
}

/** Returns the source itself when nothing is missing, so a full shop pays nothing. */
export function dataForSurface(data: StorefrontData, surface: StorefrontSurface): StorefrontData {
  if (surfaceKey(surface) === '') return data;

  const kinds: readonly SearchKind[] = [
    ...(surface.catalog ? (['products', 'collections'] as const) : []),
    ...(surface.content ? (['pages', 'articles', 'entries'] as const) : []),
  ];

  const overrides: Partial<StorefrontData> = {
    ...(surface.catalog ? {} : NO_CATALOG),
    ...(surface.content ? {} : NO_CONTENT),
    ...(surface.cart
      ? {}
      : { draftRequest: async () => ({ items: [], currency: (await data.shop()).currency }) }),
    search: async (terms, limit, _kinds, locales) => {
      const found = await data.search(terms, limit, kinds, locales);
      // Filtered again here: a source that ignores `kinds` must not leak.
      return {
        products: surface.catalog ? found.products : [],
        collections: surface.catalog ? found.collections : [],
        pages: surface.content ? found.pages : [],
        articles: surface.content ? found.articles : [],
        entries: surface.content ? (found.entries ?? []) : [],
        queries: found.queries,
      };
    },
    sitemapEntries: async (kind, page, host) =>
      servesSitemapKind(kind, surface) ? data.sitemapEntries(kind, page, host) : [],
    // Absent stays absent: a source that cannot count is asked for page one.
    ...(data.sitemapSummary
      ? {
          sitemapSummary: async (kind: string) =>
            servesSitemapKind(kind, surface)
              ? await data.sitemapSummary!(kind)
              : { pages: 0, lastmod: null },
        }
      : {}),
  };

  /**
   * Inherits from the source rather than copying it. The SQL reader is a class
   * whose methods live on its prototype, and `{ ...data }` would drop them all.
   */
  return Object.assign(Object.create(data) as StorefrontData, overrides);
}
