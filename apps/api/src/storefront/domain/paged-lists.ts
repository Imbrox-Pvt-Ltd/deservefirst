/**
 * Storefront · domain/paged-lists.ts
 * Lists that can be read a page at a time, and lookups that survive paging.
 *
 * `{% paginate %}` slices an array, which means somebody loaded all of it. An
 * object can say instead that one of its lists is read by the page, and the tag
 * asks for the page it is about to show. Kept beside the objects rather than on
 * them, because a drop is frozen and a theme must never meet this.
 * Layer: domain (pure).
 */

export interface ListPage {
  readonly items: readonly unknown[];
  readonly total: number;
}

export type ReadPage = (slice: { readonly limit: number; readonly offset: number }) => Promise<ListPage>;

/** The most of one list that one page shows, whatever a theme asks. */
export const LARGEST_PAGE = 100;

const pages = new WeakMap<object, Readonly<Record<string, ReadPage>>>();
const lookups = new WeakMap<object, (name: string, value: unknown) => object>();

/** Says which lists of this object are read by the page. */
export function readByPage<T extends object>(owner: T, lists: Readonly<Record<string, ReadPage>>): T {
  pages.set(owner, lists);
  return owner;
}

export const pageReader = (owner: unknown, name: string): ReadPage | undefined =>
  owner !== null && typeof owner === 'object' ? pages.get(owner)?.[name] : undefined;

/**
 * An object that answers for names it cannot list.
 *
 * Inside `paginate` the list's owner is replaced by one holding a single page.
 * That is made by copying properties, and a lookup has none to copy: without
 * this, every other name in it would be gone until the tag closed.
 */
export function answersByName<T extends object>(lookup: T): T {
  lookups.set(lookup, (name, value) =>
    answersByName(
      // Not a proxy OF the lookup: the language checks every answer against the
      // target, which would look the replaced name up after all.
      new Proxy({} as T, {
        get: (_target, key) => (key === name ? value : Reflect.get(lookup, key)),
        has: (_target, key) => key === name || Reflect.has(lookup, key),
        ownKeys: () => [],
        getOwnPropertyDescriptor: (_target, key) =>
          key === name
            ? { configurable: true, enumerable: false, writable: false, value }
            : Reflect.getOwnPropertyDescriptor(lookup, key),
        set: () => false,
      }),
    ),
  );
  return lookup;
}

/** The same lookup with one name answered differently, or null for any other object. */
export const withAnswer = (owner: object, name: string, value: unknown): object | null =>
  lookups.get(owner)?.(name, value) ?? null;
