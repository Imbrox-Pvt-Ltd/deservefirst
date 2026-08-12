/**
 * Storefront · application/translated-data.ts
 * The catalogue, in the language the shopper asked for.
 *
 * **B52-005.** A merchant could translate a product from Batch 52 onwards and
 * no shopper could ever see the result: `resolveTranslation` had no caller
 * outside its own test. This is that caller.
 *
 * A DECORATOR over `StorefrontData` rather than a change to every reader, for
 * two reasons that are really one. Product rows reach a page through four
 * different doors — the product page, a collection's grid, search results and
 * the recommendations section — and a translation applied at three of them is
 * a French collection whose cards click through to English. Wrapping the port
 * puts the overlay at the one place all four pass through, and leaves every
 * reader written as though translations did not exist.
 *
 * What it does NOT translate is worth stating. The `handle` is a translatable
 * field and stays in the source language here, because it is the ADDRESS: a
 * translated handle means a second URL per product per language, a router that
 * resolves both, and redirects when a merchant edits one. That is a decision
 * about URLs (§37.6), not a rendering detail, and half of it would be worse
 * than none. Collections, pages and articles are translatable too and are not
 * overlaid yet — they need the same treatment and are dated rather than
 * half-built.
 * Layer: application.
 */

import { resolveLocaleChain, resolveTranslation } from '../../core/entity-toolkit/translations';
import type { TranslationRecord } from '../../core/entity-toolkit/translations';
import type { ProductRow, SearchResults } from '../domain';
import type { ProductTranslationRow, StorefrontData } from '../api/storefront-ports';

/**
 * Wraps a store's data so every product it hands out speaks `locale`.
 *
 * Returns the original object untouched when there is nothing to do — the
 * store's own language, or a data source with no translation reader. A
 * decorator that wraps in order to do nothing is a layer of indirection that
 * only shows up in a stack trace.
 */
export function translatedData(
  data: StorefrontData,
  locale: string,
  defaultLocale: string,
): StorefrontData {
  if (locale === defaultLocale || !data.translationsOfProducts) return data;

  const chain = resolveLocaleChain({
    userLocale: locale,
    storeDefaultLocale: defaultLocale,
  }).fallbackChain;

  const translate = async (rows: readonly ProductRow[]): Promise<readonly ProductRow[]> => {
    if (rows.length === 0) return rows;

    const records = await data.translationsOfProducts!(
      rows.map((row) => row.id),
      chain,
    );
    if (records.length === 0) return rows;

    const byOwner = new Map<string, TranslationRecord[]>();
    for (const record of records) {
      const held = byOwner.get(record.ownerId) ?? [];
      held.push(asRecord(record));
      byOwner.set(record.ownerId, held);
    }

    return rows.map((row) => {
      const held = byOwner.get(row.id);
      if (!held) return row;

      return {
        ...row,
        /**
         * Core decides, not this file. `resolveTranslation` walks the chain,
         * ignores anything not published, and returns the SOURCE when nothing
         * matches — which is what an untranslated field must render as, or a
         * half-translated shop shows blanks to the customers it was translated
         * for.
         */
        title: resolveTranslation(held, 'title', chain, row.title).value,
        description: resolveTranslation(held, 'description', chain, row.description ?? '').value,
      };
    });
  };

  /**
   * The one-row case, kept separate only to read as what it is.
   *
   * `null` short-circuits before any query: a 404 must not cost a translation
   * lookup for a product that does not exist.
   */
  const translateOne = async (row: ProductRow | null): Promise<ProductRow | null> =>
    row === null ? null : ((await translate([row]))[0] ?? row);

  return {
    ...data,
    /**
     * Methods are re-bound rather than spread as functions.
     *
     * `{...data}` copies own properties, and a class instance keeps its methods
     * on the prototype — so the spread above carries the FIELDS and nothing
     * else. Delegating explicitly through the original object is what keeps
     * `this` pointing at the real reader.
     */
    ...delegateTo(data),

    productByHandle: async (handle) => translateOne(await data.productByHandle(handle)),

    recommendedProducts: async (productId, limit) =>
      translate(await data.recommendedProducts(productId, limit)),

    /**
     * Typed synchronous, actually a promise (**B51 loader trap**).
     *
     * `productsOfCollection` returns a promise cast to an array — the drops
     * await it. Translating it means keeping exactly that shape: return the
     * promise, cast the same way, and let the awaiting caller resolve it. A
     * version that awaited here and returned an array would type-check and
     * render an empty grid.
     */
    productsOfCollection: (collectionId, criteria, sort) =>
      Promise.resolve(data.productsOfCollection(collectionId, criteria, sort)).then(
        translate,
      ) as unknown as readonly ProductRow[],

    search: async (terms, limit): Promise<SearchResults> => {
      const results = await data.search(terms, limit);
      return { ...results, products: await translate(results.products) };
    },
  };
}

/** Core's shape, from the storefront's row. */
function asRecord(row: ProductTranslationRow): TranslationRecord {
  return {
    storeId: '' as never,
    resourceEntity: 'Product',
    resourceId: row.ownerId,
    field: row.field,
    locale: row.locale,
    value: row.value,
    status: row.status === 'draft' ? 'draft' : 'published',
    outdated: row.outdated,
    updatedAt: new Date(0),
  };
}

/**
 * Every method of the wrapped reader, bound to it.
 *
 * Written once here rather than as forty forwarding lines: the port grows, and
 * a decorator that has to be edited whenever a method is added is a decorator
 * that will one day silently drop one.
 */
function delegateTo(data: StorefrontData): Partial<StorefrontData> {
  const bound: Record<string, unknown> = {};
  for (const name of methodNamesOf(data)) {
    const value = (data as unknown as Record<string, unknown>)[name];
    if (typeof value === 'function') bound[name] = (value as (...args: never[]) => unknown).bind(data);
  }
  return bound as Partial<StorefrontData>;
}

function methodNamesOf(instance: object): string[] {
  const names = new Set<string>();
  let current: object | null = instance;
  while (current && current !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(current)) {
      if (name !== 'constructor') names.add(name);
    }
    current = Object.getPrototypeOf(current) as object | null;
  }
  return [...names];
}
