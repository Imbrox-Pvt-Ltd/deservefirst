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
 * **B53-005** extended it to collections, pages and articles, which is what
 * makes a translated shop coherent rather than half-done: Batch 53 shipped
 * French product cards under an English collection title, and that reads as a
 * bug rather than as a partially translated shop.
 *
 * The `handle` is the field to watch, because it is the ADDRESS. A translated
 * handle means a second URL per record per language, a router that resolves
 * both, redirects when a merchant edits one, canonicals that pick one, and a
 * sitemap that lists the right one — §37.6, not a rendering detail, and any
 * subset of it is worse than none. So it is overlaid **per entity, as each
 * entity earns it**: products from Batch 58, collections from Batch 60. Pages,
 * blog posts, blogs and policies still translate their text and keep their
 * source address, and their panels do not offer the field at all.
 * Layer: application.
 */

import { resolveLocaleChain, resolveTranslation } from '../../core/entity-toolkit/translations';
import { entryPath, entryTranslationKey, fieldNameTranslationKey, isTranslatedKind, translatedValue, translationSource } from '@deservefirst/contracts';
import type { TranslationRecord } from '../../core/entity-toolkit/translations';
import type {
  ArticleRow,
  BlogRow,
  PolicyRow,
  CollectionRow,
  ContentTypeRow,
  EntryRow,
  PageRow,
  ProductRow,
  SearchResults,
} from '../domain';
import type { ProductTranslationRow, StorefrontData } from '../api/storefront-ports';
import { fieldTypeOf } from '../../modules/content/contracts';
import { shownValue } from '../infrastructure/sql-custom-data';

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
        /**
         * The ADDRESS, in this language (**B57-004**).
         *
         * Overlaid only now that all three parts of §37.6 exist: the router
         * resolves both handles, editing one records a redirect, and the
         * canonical and alternates name one address per language. Before that
         * this line would have produced links to URLs nothing served — which
         * is precisely why it was withheld through five batches.
         *
         * Every URL a drop builds comes from this field, so a product card, a
         * `within` link, the canonical and the JSON-LD all move together.
         */
        handle: resolveTranslation(held, 'handle', chain, row.handle).value,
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

  /**
   * The same overlay for anything with a title (**B53-005**).
   *
   * Generic over the row rather than four near-copies: what differs is the
   * satellite table and which fields carry text, and both are arguments.
   * Whether `handle` is in a list is per entity — see the note at the top:
   * collections carry it, pages, posts, blogs and policies do not.
   */
  const translateRows = async <TRow extends { readonly id: string }>(
    table:
      | 'collections_translations'
      | 'pages_translations'
      | 'blog_posts_translations'
      | 'blogs_translations'
      | 'policies_translations',
    rows: readonly TRow[],
    fields: readonly (keyof TRow & string)[],
  ): Promise<readonly TRow[]> => {
    if (rows.length === 0 || !data.translationsOfEntity) return rows;

    const records = await data.translationsOfEntity(
      table,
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

      const overlay: Record<string, unknown> = {};
      for (const field of fields) {
        const source = row[field];
        overlay[field] = resolveTranslation(
          held,
          field,
          chain,
          typeof source === 'string' ? source : '',
        ).value;
      }
      return { ...row, ...overlay };
    });
  };

  /**
   * The fields a collection carries, `handle` among them (**B59-004**).
   *
   * Named once because five call sites read collections — the page itself, the
   * directory, search results, and the `within` link every product card under
   * a collection builds — and a list that included the address at four of them
   * would be a French collection whose cards link to an English URL.
   *
   * `handle` is here only now that all four parts of §37.6 exist for this
   * entity: the router resolves both addresses, a rename records a 301, the
   * canonical and alternates pick one per language, and the sitemap lists each
   * language's own. Before that this field produced links to URLs nothing
   * served, which is why it was withheld from Batch 52 to Batch 59.
   */
  const COLLECTION_FIELDS = ['title', 'description', 'handle'] as const;

  /**
   * A page's fields, `handle` among them from Batch 61 (**B59-004**).
   *
   * `body` is the page — an About page IS the copy — and the address moves
   * with it now that all four §37.6 parts exist for this entity. Policies read
   * through `policyByKind` rather than this, and articles, blogs and policies
   * still keep their source address.
   */
  const PAGE_FIELDS = ['title', 'body', 'handle'] as const;

  /**
   * A post's fields, `handle` among them from Batch 62 (**B61-004**).
   *
   * The blog's index, the prev/next links and every search result build their
   * URLs from this field, so they all move to the French address together —
   * and they all keep the blog's source handle, which is the segment this
   * batch deliberately does not translate.
   */
  /**
   * A blog's fields, `handle` among them from Batch 63 (**B62-004**).
   *
   * The heading on `/fr-ca/blogs/nouvelles`, and — because a blog's handle is a
   * SEGMENT of every post URL — the first half of every link an article card,
   * a prev/next control or a search result builds. Overlaid only now that the
   * rename fans out into a redirect per post, so the old segment keeps working.
   */
  const BLOG_FIELDS = ['title', 'handle'] as const;

  const translateBlog = async (row: BlogRow | null): Promise<BlogRow | null> =>
    translateOneRow('blogs_translations', row, [...BLOG_FIELDS]) as Promise<BlogRow | null>;

  const ARTICLE_FIELDS = ['title', 'body', 'excerpt', 'handle'] as const;

  const translateArticle = async (row: ArticleRow | null): Promise<ArticleRow | null> =>
    translateOneRow('blog_posts_translations', row, [
      ...ARTICLE_FIELDS,
    ]) as Promise<ArticleRow | null>;

  const translatePage = async (row: PageRow | null): Promise<PageRow | null> =>
    translateOneRow('pages_translations', row, [...PAGE_FIELDS]) as Promise<PageRow | null>;

  const translateCollection = async (row: CollectionRow | null): Promise<CollectionRow | null> =>
    translateOneRow('collections_translations', row, [
      ...COLLECTION_FIELDS,
    ]) as Promise<CollectionRow | null>;

  const translateOneRow = async <TRow extends { readonly id: string }>(
    table:
      | 'collections_translations'
      | 'pages_translations'
      | 'blog_posts_translations'
      | 'blogs_translations'
      | 'policies_translations',
    row: TRow | null,
    fields: readonly (keyof TRow & string)[],
  ): Promise<TRow | null> =>
    row === null ? null : ((await translateRows(table, [row], fields))[0] ?? row);

  /**
   * An entry in this language: its words, its name and its address.
   *
   * Its fields are the merchant's own, so each is stored under its own key. A
   * type switched off for translation keeps its original words, whatever was
   * written while it was on.
   */
  const translateEntries = async <TEntry extends EntryRow>(entries: readonly TEntry[]): Promise<readonly TEntry[]> => {
    const wanted = entries.filter((entry) => entry.translatable);
    if (wanted.length === 0 || !data.translationsOfEntity) return entries;
    const records = await data.translationsOfEntity(
      'metaobject_entries_translations',
      [...new Set(wanted.map((entry) => entry.id))],
      chain,
    );
    if (records.length === 0) return entries;
    return entries.map((entry) => {
      const held = entry.translatable ? records.filter((record) => record.ownerId === entry.id).map(asRecord) : [];
      return held.length === 0 ? entry : entryIn(entry, (field, source) => resolveTranslation(held, field, chain, source).value);
    });
  };

  const translateEntry = async <TEntry extends EntryRow>(entry: TEntry | null): Promise<TEntry | null> =>
    entry && ((await translateEntries([entry]))[0] ?? entry);

  const translateType = async (type: ContentTypeRow | null): Promise<ContentTypeRow | null> => {
    if (!type?.settings.translatable || !data.translationsOfEntity) return type;
    const held = (await data.translationsOfEntity('metaobject_definitions_translations', [type.id], chain)).map(asRecord);
    if (held.length === 0) return type;
    const say = (field: string, source: string) => resolveTranslation(held, field, chain, source).value;
    const { listTitle } = type.settings;
    return {
      ...type,
      name: say('name', type.name),
      fields: type.fields.map((field) => ({ ...field, name: say(fieldNameTranslationKey(field.key), field.name) })),
      settings: { ...type.settings, listTitle: listTitle === null ? null : say('listTitle', listTitle) },
    };
  };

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

    /**
     * The product at this address, in this language (**B57-004**).
     *
     * Two addresses can reach one product inside a locale: the handle the
     * merchant translated, and the source handle the product has always had.
     * Both resolve; the handler 301s the second onto the first, because one
     * page must have one address (§37.6).
     *
     * The source lookup runs first — it is the common case and it is indexed.
     * The translated lookup is the fallback, so an untranslated shop pays
     * nothing for a feature it does not use.
     */
    productByHandle: async (handle) => {
      const bySource = await data.productByHandle(handle);
      if (bySource) return translateOne(bySource);

      const byTranslation = await data.productByTranslatedHandle?.(handle, chain);
      return byTranslation ? translateOne(byTranslation) : null;
    },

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

    search: async (terms, limit, kinds): Promise<SearchResults> => {
      const results = await data.search(terms, limit, kinds, chain);
      return {
        ...results,
        products: await translate(results.products),
        // A search that returned French products and English collections would
        // be a results page in two languages (**B53-005**).
        collections: await translateRows(
          'collections_translations',
          results.collections,
          [...COLLECTION_FIELDS],
        ),
        pages: await translateRows('pages_translations', results.pages, [...PAGE_FIELDS]),
        articles: await translateRows('blog_posts_translations', results.articles, [
          ...ARTICLE_FIELDS,
        ]),
        entries: await translateEntries(results.entries ?? []),
      };
    },

    /**
     * The collection at this address, in this language (**B59-004**).
     *
     * The product's rule one entity along: two addresses reach one collection
     * inside a locale — the handle the merchant translated, and the source
     * handle it has always had — both resolve, and the handler 301s the second
     * onto the first.
     *
     * The source lookup runs first because it is the common case, it is
     * indexed, and it is the one that answers for the synthetic `all`
     * collection, which is a view of the catalogue rather than a record and so
     * has no translations to find.
     */
    collectionByHandle: async (handle) => {
      const bySource = await data.collectionByHandle(handle);
      if (bySource) return translateCollection(bySource);

      const byTranslation = await data.collectionByTranslatedHandle?.(handle, chain);
      return byTranslation ? translateCollection(byTranslation) : null;
    },

    /**
     * Every collection in the directory, translated in one query (**B53-005**).
     *
     * `/collections` renders them all, so translating them one at a time would
     * be a query per card on the one page guaranteed to show every card.
     */
    allCollections: async (limit) =>
      translateRows('collections_translations', await data.allCollections(limit), [
        ...COLLECTION_FIELDS,
      ]) as Promise<readonly CollectionRow[]>,

    /**
     * The page at this address, in this language (**B59-004**).
     *
     * Products, then collections, now pages — same rule, third time: both
     * addresses resolve inside a locale and the handler 301s the source one
     * onto the translated one. The reader behind the fallback repeats the
     * page's publication rule, so a draft page cannot acquire a public French
     * URL that its English address refuses to serve.
     */
    pageByHandle: async (handle) => {
      const bySource = await data.pageByHandle(handle);
      if (bySource) return translatePage(bySource);

      const byTranslation = await data.pageByTranslatedHandle?.(handle, chain);
      return byTranslation ? translatePage(byTranslation) : null;
    },



    /**
     * The blog an article belongs to, which the article page names.
     *
     * Typed synchronous and actually a promise — the loader trap again, so the
     * shape is preserved exactly.
     */
    /**
     * The blog an article belongs to, which the article page names and whose
     * handle is a segment of every link it builds (**B62-004**).
     *
     * Typed synchronous and actually a promise — the loader trap again, so the
     * shape is preserved exactly.
     */
    blogOfArticle: (blogId) =>
      Promise.resolve(data.blogOfArticle(blogId)).then((row) =>
        translateOneRow('blogs_translations', row, [...BLOG_FIELDS]),
      ) as unknown as BlogRow | null,

    /**
     * A policy, in the language the shopper is reading (**B56-004**).
     *
     * The one page on a storefront a customer is told they are AGREEING to —
     * a refund policy in a language they cannot read is the least acceptable
     * place for the source text to leak through.
     */
    policyByHandle: async (handle) =>
      translateOneRow('policies_translations', await data.policyByHandle(handle), [
        'title',
        'body',
      ]) as Promise<PolicyRow | null>,

    /**
     * The footer's copy of them, keyed by kind.
     *
     * A theme renders `shop.refund_policy.title` in the footer of every page,
     * so translating only the policy PAGE would leave the link that reaches it
     * in English on the French storefront.
     */
    policies: async () => {
      const byKind = await data.policies();
      const rows = Object.values(byKind);
      if (rows.length === 0) return byKind;

      /**
       * `title` and `body`, and deliberately not `handle` (**B63-004**).
       *
       * The one address on this platform that does not translate. A policy is
       * addressed by KIND — `/policies/refund-policy` comes from a closed
       * vocabulary this platform owns, not from words a merchant typed — so
       * there is nothing to translate and the resource no longer claims there
       * is. Decided in Batch 64; see `content/domain/policy.ts`.
       */
      const translated = await translateRows('policies_translations', rows, ['title', 'body']);
      return Object.fromEntries(
        Object.entries(byKind).map(([kind, row]) => [
          kind,
          translated.find((entry) => entry.id === row.id) ?? row,
        ]),
      );
    },

    /**
     * The article at this address, in this language (**B61-004**).
     *
     * Fourth entity, same rule, with one difference that is the whole of the
     * dual-handle decision: `blogHandle` is matched against the blog's SOURCE
     * handle in both lookups, because a blog has no translated address. Only
     * the post segment moves.
     */
    /**
     * The article at this address, in this language — BOTH segments
     * (**B62-004**).
     *
     * Batch 62 could match the blog segment against the source handle alone,
     * because a blog had no translated address. It has one now, so
     * `/fr-ca/blogs/{blog}/{post}` has four readings — either segment may be a
     * source handle or a translated one — and every one of them must resolve,
     * because links written before either translation still point at them.
     *
     * Resolved segment by segment rather than as a four-armed join: the blog
     * is found first (source handle, then translated), and the post is then
     * looked up WITHIN that blog by its own two handles. The common case — an
     * untranslated shop, or both segments already correct — still costs one
     * query, and no combination costs more than four.
     */
    articleByHandle: async (blogSegment, postSegment) => {
      const direct = await data.articleByHandle(blogSegment, postSegment);
      if (direct) return translateArticle(direct);

      /**
       * The blog this URL names, whichever of its handles was used. Read
       * undecorated, because what the post lookup needs is its SOURCE handle.
       */
      const blog =
        (await data.blogByHandle(blogSegment)) ??
        (await data.blogByTranslatedHandle?.(blogSegment, chain)) ??
        null;
      if (!blog) return null;

      /**
       * Only when the segment used was NOT the source handle — otherwise this
       * repeats the lookup that already missed.
       */
      const underSource =
        blog.handle === blogSegment ? null : await data.articleByHandle(blog.handle, postSegment);
      if (underSource) return translateArticle(underSource);

      const byTranslation = await data.articleByTranslatedHandle?.(
        blog.handle,
        postSegment,
        chain,
      );
      return byTranslation ? translateArticle(byTranslation) : null;
    },

    /**
     * The blog at this address, in this language (**B62-004**).
     *
     * The fifth and last entity to resolve two addresses: the handle the
     * merchant translated, and the source handle every existing link uses.
     */
    blogByHandle: async (handle) => {
      const bySource = await data.blogByHandle(handle);
      if (bySource) return translateBlog(bySource);

      const byTranslation = await data.blogByTranslatedHandle?.(handle, chain);
      return byTranslation ? translateBlog(byTranslation) : null;
    },

    /**
     * A blog's index, typed synchronous and actually a promise — the loader
     * trap again, so it keeps exactly that shape.
     */
    articlesOfBlog: (blogId, tags) =>
      Promise.resolve(data.articlesOfBlog(blogId, tags)).then((rows) =>
        translateRows('blog_posts_translations', rows, [...ARTICLE_FIELDS]),
      ) as unknown as readonly ArticleRow[],

    newestArticles: async () =>
      translateRows(
        'blog_posts_translations',
        (await data.newestArticles?.()) ?? [],
        [...ARTICLE_FIELDS],
      ),

    allBlogs: async () =>
      translateRows('blogs_translations', (await data.allBlogs?.()) ?? [], [...BLOG_FIELDS]),

    feedArticles: async (blogId, limit) =>
      translateRows(
        'blog_posts_translations',
        (await data.feedArticles?.(blogId, limit)) ?? [],
        [...ARTICLE_FIELDS],
      ),

    contentTypeAt: async (address) => translateType((await data.contentTypeAt?.(address)) ?? null),
    contentTypeNamed: async (type) => translateType((await data.contentTypeNamed?.(type)) ?? null),
    publishedEntries: async (ids) => translateEntries((await data.publishedEntries?.(ids)) ?? []),
    referencedPages: async (ids) =>
      translateRows('pages_translations', (await data.referencedPages?.(ids)) ?? [], [...PAGE_FIELDS]),
    referencedArticles: async (ids) =>
      translateRows('blog_posts_translations', (await data.referencedArticles?.(ids)) ?? [], [...ARTICLE_FIELDS]),
    referencedBlogs: async (ids) =>
      translateRows('blogs_translations', (await data.referencedBlogs?.(ids)) ?? [], [...BLOG_FIELDS]),
    entriesOf: async (typeId, slice) => {
      const found = await data.entriesOf(typeId, slice);
      return { ...found, entries: await translateEntries(found.entries) };
    },
    entryAt: async (typeId, handle) =>
      translateEntry(
        (await data.entryAt(typeId, handle)) ??
          (await data.entryByTranslatedHandle?.(typeId, handle, chain)) ??
          null,
      ),
  };
}

/** Core's shape, from the storefront's row. */
function entryIn<TEntry extends EntryRow>(entry: TEntry, say: (field: string, source: string) => string): TEntry {
  const handle = say('handle', entry.handle);
  const fields = Object.fromEntries(
    Object.entries(entry.fields).map(([key, field]) => {
      const type = fieldTypeOf(field.type);
      if (type === null || !isTranslatedKind(type)) return [key, field];
      const said = say(entryTranslationKey(key), translationSource(field.value));
      // Cleaned as its original was: somebody else may have written it.
      return [key, said === '' ? field : { ...field, value: shownValue(type, translatedValue(type, said)) }];
    }),
  );
  const named = entry.nameKey === null ? null : fields[entry.nameKey]?.value;
  return {
    ...entry,
    handle,
    fields,
    name: typeof named === 'string' && named.trim() !== '' ? named : entry.name === entry.handle ? handle : entry.name,
    url: entry.typeAddress === null ? null : entryPath(entry.typeAddress, handle),
  };
}

export function asRecord(row: ProductTranslationRow): TranslationRecord {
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
