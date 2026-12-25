/**
 * Storefront · infrastructure/sql-storefront-data.ts
 * The storefront ports, backed by the database.
 *
 * Every query here runs on behalf of an anonymous visitor, which changes what
 * "correct" means. There is no permission to check and no session to fall back
 * on, so two conditions have to be in the SQL itself rather than applied by a
 * caller who might forget:
 *
 *   · **store_id**, from the tenant context rather than from an argument. An
 *     argument can be forged by whatever built it; the context is set once, by
 *     the transport, from the resolved host.
 *   · **published**, because a by-handle lookup is a handle oracle. A visitor
 *     can ask for any name, so a draft that answers is a draft that leaked.
 *
 * The relation loaders are synchronous by signature because drops read them
 * during rendering. They return promises, which the engine awaits — measured,
 * and the reason drops can be lazy at all.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { readStoreBrand, storefrontPaths } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { EMPTY_SEO, parseEnabledLocales, type SeoFields } from '../../core/entity-toolkit';
import { requireStoreContext } from '../../core/tenant-context';
import {
  add,
  and,
  as,
  caseWhen,
  coalesce,
  col,
  compare,
  contains,
  count,
  countDistinct,
  escapeLikeTerm,
  exactly,
  exists,
  inList,
  isNotNull,
  isNull,
  like,
  lower,
  max,
  mul,
  min,
  never,
  not,
  now as sqlNow,
  or,
  sub,
  scalar,
  star,
  sum,
  Query,
  type Condition as SqlCondition,
  type Expression,
} from '../../core/query';
import type { SearchKind } from '../api/storefront-ports';
import { changedSince } from './content-changes';
import { entriesOf, entriesSaying, entryAt, entryTranslatedAs, savedEntry, typeAt, typeNamed } from './sql-content-types';
import type { NamedKind } from '../domain/entry-loaders';
import { idsNamed } from './sql-setting-names';
import { libraryFiles, LIVE_ENTRY, onUnlessOff, PAGES_OF_TYPE, publishedEntries, type FileUrl } from './sql-custom-data';
import {
  DEFAULT_SORT,
  FILTER_PARAMS,
  NO_FILTERS,
  allProductsCollection,
  isAllProducts,
  isRequestToken,
  mentions,
  recordsPerSitemap,
  type EntrySlice,
  type SeoOwnerTable,
  type StorefrontSurface,
  type SitemapSummary,
} from '../domain';
import type {
  ProductTranslationRow,
  SavedContent,
  StorefrontData,
  TranslationTable,
} from '../api/storefront-ports';
import type {
  ArticleRow,
  CartRow,
  BlogRow,
  CollectionRow,
  FilterCriteria,
  FilterRow,
  MetafieldRow,
  MetafieldTree,
  ImageRow,
  PageRow,
  PolicyRow,
  PreviewableContent,
  ProductRow,
  RedirectRule,
  SearchResults,
  ShopRow,
  SitemapEntry,
  StoreAvailabilityRow,
  VariantRow,
} from '../domain';
import { SqlCurrentHandles } from './sql-current-handles';

interface Row extends Record<string, unknown> {}


/**
 * A published article is only PUBLIC once its date has arrived.
 *
 * `blog.ts` has carried `isVisible` and this exact warning since it was
 * written — "a storefront that filtered on status alone would publish every
 * scheduled post immediately, which is the whole point of scheduling and
 * exactly the bug that would reach a customer before anybody noticed" — and
 * every storefront read did filter on status alone. A post dated next Friday
 * was readable today.
 *
 * Written as SQL rather than by loading rows and calling `isVisible`, because
 * these queries paginate and count: filtering after the fact would return short
 * pages and wrong totals. The rule is the same one; this is where it has to be
 * enforced.
 */
/** Which records one sitemap file holds. */
interface SitemapSlice {
  readonly limit: number;
  readonly offset: number;
}

function sliceFor(page: number, locales: readonly string[]): SitemapSlice {
  const limit = recordsPerSitemap(locales.length);
  return { limit, offset: (Math.max(1, page) - 1) * limit };
}

/** A column that is present but blank is the same as absent, for SEO. */
function textOrNull(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' ? null : text;
}

export const LIVE_ARTICLE = (alias?: string): SqlCondition => {
  const column = alias ? `${alias}.published_at` : 'published_at';
  return and(isNotNull(col(column)), compare(col(column), '<=', sqlNow()));
};

/** One home page's worth: a post's whole text comes with it. */
const NEWEST_ARTICLES = 24;

export class SqlStorefrontData implements StorefrontData {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly storefrontHost: string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * The Query Adapter, holding EVERY store-scoped table this file reads.
     *
     * Built from the executor this class already holds when one is not passed,
     * so no construction site changed.
     *
     * The list must be complete, and that is not a style preference — it is
     * B31-002. Batch 30 declared the two tables it happened to migrate,
     * `blog_posts` and `blogs`. Batch 31 migrated the rest of the file and did
     * not extend the list, so every read of `products`, `collections`, `pages`,
     * `policies` and the rest lost its tenant predicate — a product lookup by
     * handle carried no store term at all.
     *
     * What that actually did, measured rather than assumed: the QueryGuard
     * refused the statement and every storefront page returned **500**. Twelve
     * of these fourteen tables are declared store-scoped in a manifest, so the
     * guard knows them, and it stopped the read before it reached the database.
     * No customer ever saw another merchant's rows. The boundary held — by the
     * guard, which is the layer that exists for exactly this, and not by this
     * list, which was wrong.
     *
     * It reached a running server because omission is the ONE way out of tenant
     * scope that nobody has to type. `scope: 'none'` is a deliberate word in
     * the source; a table missing from this list looks exactly like a table
     * that is here. `tenant-scope-declared.test.mjs` now closes that gap by
     * comparing this list against every table the file actually names — and the
     * storefront's test doubles now run through the guard, because 1917 tests
     * passed against a storefront that answered 500 on every path.
     *
     * `stores` is absent on purpose — it is org-scoped and reads with
     * `scope: 'none'`, because the store id IS the predicate there.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [
        'blog_posts',
        'blog_posts_seo',
        'blog_posts_tags',
        'blogs',
        'blogs_seo',
        'collections',
        'collections_seo',
        'locations',
        'pages',
        'pages_seo',
        'policies',
        'product_images',
        'product_variants',
        'products',
        'products_seo',
        'products_tags',
        // A product's other languages (**B52-005**). Declared here for the
        // reason B31-002 taught this file: the list must be complete or the
        // guard refuses the query at runtime, naming both fixes.
        'products_translations',
        // The rest of the family (**B53-005**) — declared for the same reason:
        // the guard refuses a query against a table this list omits, naming
        // both fixes, and finding that at runtime is the point.
        'collections_translations',
        'pages_translations',
        'blog_posts_translations',
        'blogs_translations',
        'policies_translations',
        // Content types and their entries. Without these the sitemap, the SEO
        // fields and the translations of an entry carry no store.
        'metaobject_definitions',
        'metaobject_definitions_seo',
        'metaobject_definitions_translations',
        'metaobject_entries',
        'metaobject_entries_seo',
        'metaobject_entries_translations',
        'request_lines',
        'requests',
        'url_redirects',
      ],
    }),
    /** Where a library file is served from. Without it a file has no address. */
    private readonly fileUrl: FileUrl = () => '',
  ) {}

  /**
   * The store this request belongs to.
   *
   * Read from the ambient context on every query rather than captured in the
   * constructor. An instance built once and reused across requests would
   * otherwise serve whichever store happened to construct it — the exact bug
   * the context exists to make impossible.
   */
  private storeId(): string {
    return requireStoreContext('storefront.query').storeId;
  }

  async shop(): Promise<ShopRow> {
    /**
     * `scope: 'none'` because `stores` is the table that DEFINES a store rather
     * than one scoped by it — the id IS the predicate.
     */
    const row = await this.query
      .table<Row>('stores', { scope: 'none' })
      .select('id', 'handle', 'name', 'base_currency', 'default_locale', 'locales', 'time_zone', 'brand')
      .where('id', this.storeId())
      .first();

    if (!row) throw new Error('the resolved store no longer exists');

    return {
      id: String(row.id),
      handle: String(row.handle),
      name: String(row.name),
      // Derived rather than stored: custom domains are a later feature, and a
      // half-built column would be a second source of truth for the same thing.
      domain: `${String(row.handle)}.${this.storefrontHost}`,
      currency: String(row.base_currency ?? 'USD'),
      timeZone: String(row.time_zone ?? 'UTC'),
      brand: readStoreBrand(row.brand),
      /**
       * Every language the merchant publishes in, not just the default
       * (**B51-004**).
       *
       * `shop.enabled_locales` is what a theme's language switcher renders, so
       * answering with one entry made every store look monolingual whatever the
       * merchant had chosen. Core's reader, so this and the settings screen
       * cannot disagree about a store that has never opened the languages card.
       */
      enabledLocales: parseEnabledLocales(row.locales, String(row.default_locale ?? '')).filter(
        (locale) => locale !== '',
      ),
    };
  }

  async settings(): Promise<Record<string, unknown>> {
    // Theme settings live in the theme's own `config/settings_data.json`, which
    // the ThemeSource reads. Nothing store-level overrides them yet.
    return {};
  }

  /**
   * A published product by handle.
   *
   * `status = 'active'` is the published filter, and it is in the SQL rather
   * than applied afterwards for a reason: this is the query `all_products`
   * calls with a handle a visitor supplied.
   */
  async productByHandle(handle: string): Promise<ProductRow | null> {
    const row = await this.query
      .table<Row>('products')
      .where('handle', handle)
      .where('status', 'active')
      .whereNull('deleted_at')
      .first();
    return row ? toProduct(row) : null;
  }

  /**
   * A product addressed by its handle IN ANOTHER LANGUAGE (**B57-004**).
   *
   * The merchant has been able to translate a handle since Batch 52 — the
   * panel offers it because the entity declares it translatable — and nothing
   * has ever read one back, so `/fr-ca/products/chemise-en-lin` was a 404 on a
   * shop that had translated the handle. This is the reader.
   *
   * A join rather than two queries: the translation names the product and the
   * product carries everything a page needs, and a two-step would let a row
   * published in one and not the other slip through between them.
   *
   * `status = 'active'` and `deleted_at IS NULL` are repeated from the source
   * lookup deliberately — a translated address must not reach a product the
   * unprefixed address would refuse to show.
   */
  async productByTranslatedHandle(
    handle: string,
    locales: readonly string[],
  ): Promise<ProductRow | null> {
    if (locales.length === 0) return null;

    const row = await this.query
      .table<Row>('products', { alias: 'p' })
      /**
       * The product's own columns, and only those.
       *
       * `p.*` rather than a written-out list — which is what the first version
       * had, and it named four columns (`unit_quantity_value` and friends) that
       * `toProduct` reads defensively and this schema does not have, so every
       * translated address answered **500**. The alias is what keeps the join's
       * `value` and `locale` out; the list was solving a problem the alias
       * already solves, and inventing a second copy of the products schema is
       * how it went wrong. The other product reads in this file do the same.
       */
      .select(star('p'))
      .join(
        'products_translations',
        and(
          compare(col('t.store_id'), '=', col('p.store_id')),
          compare(col('t.owner_id'), '=', col('p.id')),
          compare(col('t.field'), '=', 'handle'),
          compare(col('t.status'), '=', 'published'),
          compare(col('t.value'), '=', handle),
        ),
        't',
      )
      .whereIn('t.locale', [...locales])
      .where('p.status', 'active')
      .whereNull('p.deleted_at')
      .first();

    return row ? toProduct(row) : null;
  }

  /**
   * What this product is called, per language, for `hreflang` (**B57-004**).
   *
   * Every published locale in one query. A page carries one alternate per
   * language the store publishes in, and asking per language would be a query
   * per link in a head.
   */
  async handlesOfProduct(
    productId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>> {
    if (locales.length === 0) return {};

    const rows = await this.query
      .table<Row>('products_translations')
      .select('locale', 'value')
      .where('owner_id', productId)
      .where('field', 'handle')
      .where('status', 'published')
      .whereIn('locale', [...locales])
      .get();

    return Object.fromEntries(
      rows
        .filter((row) => String(row.value ?? '').trim() !== '')
        .map((row) => [String(row.locale), String(row.value)]),
    );
  }

  /**
   * A collection addressed by its handle IN ANOTHER LANGUAGE (**B59-004**).
   *
   * The product's reader one entity along, and the same three repeated rules:
   * a join rather than two queries, `p.*` behind the alias rather than a
   * written-out column list (**B58-002**), and the source lookup's own
   * conditions repeated so a translated address cannot reach a collection the
   * unprefixed address would refuse to show. A collection has no `status` —
   * it is visible because it exists — so `deleted_at IS NULL` is the whole of
   * that condition here.
   *
   * The automatic `all` collection is deliberately NOT synthesised here, and
   * `collectionByHandle` still is: `all` is a name this platform gives a view
   * of the catalogue, not a record a merchant can translate, so a store whose
   * French shoppers should see `/fr-ca/collections/tout` needs a real
   * collection. Returning the synthetic one from a translated lookup would
   * invent an address no merchant ever typed.
   */
  async collectionByTranslatedHandle(
    handle: string,
    locales: readonly string[],
  ): Promise<CollectionRow | null> {
    if (locales.length === 0) return null;

    const row = await this.query
      .table<Row>('collections', { alias: 'c' })
      .select(star('c'))
      .join(
        'collections_translations',
        and(
          compare(col('t.store_id'), '=', col('c.store_id')),
          compare(col('t.owner_id'), '=', col('c.id')),
          compare(col('t.field'), '=', 'handle'),
          compare(col('t.status'), '=', 'published'),
          compare(col('t.value'), '=', handle),
        ),
        't',
      )
      .whereIn('t.locale', [...locales])
      .whereNull('c.deleted_at')
      .first();

    return row
      ? {
          id: String(row.id),
          handle: String(row.handle),
          title: String(row.title),
          description: row.description as string | null,
          updatedAt: row.updated_at as string | null,
        }
      : null;
  }

  /** What this collection is called, per language, for `hreflang` (**B59-004**). */
  async handlesOfCollection(
    collectionId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>> {
    if (locales.length === 0) return {};

    const rows = await this.query
      .table<Row>('collections_translations')
      .select('locale', 'value')
      .where('owner_id', collectionId)
      .where('field', 'handle')
      .where('status', 'published')
      .whereIn('locale', [...locales])
      .get();

    return Object.fromEntries(
      rows
        .filter((row) => String(row.value ?? '').trim() !== '')
        .map((row) => [String(row.locale), String(row.value)]),
    );
  }

  async collectionByHandle(handle: string): Promise<CollectionRow | null> {
    const row = await this.query
      .table<Row>('collections')
      .where('handle', handle)
      .whereNull('deleted_at')
      .first();


    /**
     * The automatic collection, when no real one claims the handle.
     *
     * AFTER the lookup, not before: a merchant who genuinely created a
     * collection called `all` keeps it. Shadowing a real one would hide
     * products they deliberately grouped, with nothing to explain why.
     */
    if (!row && isAllProducts(handle)) {
      const shop = await this.shop();
      return allProductsCollection(shop.name);
    }

    return row
      ? {
          id: String(row.id),
          handle: String(row.handle),
          title: String(row.title),
          description: row.description as string | null,
          updatedAt: row.updated_at as string | null,
        }
      : null;
  }

  async allCollections(limit: number): Promise<readonly CollectionRow[]> {
    const rows = await this.query
      .table<Row>('collections')
      .select('id', 'handle', 'title', 'description', 'updated_at')
      .whereNull('deleted_at')
      .orderBy('title', 'ASC')
      .limit(limit)
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      handle: String(row.handle),
      title: String(row.title),
      description: row.description as string | null,
      updatedAt: row.updated_at as string | null,
    }));
  }

  async pageByHandle(handle: string): Promise<PageRow | null> {
    const row = await this.query
      .table<Row>('pages')
      .whereCondition(exactly('handle', handle))
      .where('status', 'published')
      .whereNull('deleted_at')
      .first();

    return row ? toPage(row) : null;
  }

  async contactPageHandle(): Promise<string | null> {
    const row = await this.query
      .table<Row>('pages')
      .select('handle')
      .where('template_suffix', 'contact')
      .where('status', 'published')
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .first();
    return row ? String(row.handle) : null;
  }

  /**
   * A page addressed by its handle IN ANOTHER LANGUAGE (**B59-004**).
   *
   * The third entity to get one, and the first where the source lookup's own
   * conditions carry a **publication rule**: a page is `draft` until the
   * merchant publishes it, and `pageByHandle` refuses a draft. Repeating
   * `status = 'published'` here is not defensive tidiness — without it a
   * merchant could translate the handle of a page they have not published and
   * hand the world a public URL for unpublished copy, through a door the
   * unprefixed address keeps shut. Same for `deleted_at`.
   *
   * `p.*` behind the alias rather than a written-out column list (**B58-002**),
   * and a join rather than two queries so a row published in one and not the
   * other cannot slip through between them.
   */
  async pageByTranslatedHandle(
    handle: string,
    locales: readonly string[],
  ): Promise<PageRow | null> {
    if (locales.length === 0) return null;

    const row = await this.query
      .table<Row>('pages', { alias: 'p' })
      .select(star('p'))
      .join(
        'pages_translations',
        and(
          compare(col('t.store_id'), '=', col('p.store_id')),
          compare(col('t.owner_id'), '=', col('p.id')),
          compare(col('t.field'), '=', 'handle'),
          compare(col('t.status'), '=', 'published'),
          exactly('t.value', handle),
        ),
        't',
      )
      .whereIn('t.locale', [...locales])
      .where('p.status', 'published')
      .whereNull('p.deleted_at')
      .first();

    return row ? toPage(row) : null;
  }

  /** What this page is called, per language, for `hreflang` (**B59-004**). */
  async handlesOfPage(
    pageId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>> {
    if (locales.length === 0) return {};

    const rows = await this.query
      .table<Row>('pages_translations')
      .select('locale', 'value')
      .where('owner_id', pageId)
      .where('field', 'handle')
      .where('status', 'published')
      .whereIn('locale', [...locales])
      .get();

    return Object.fromEntries(
      rows
        .filter((row) => String(row.value ?? '').trim() !== '')
        .map((row) => [String(row.locale), String(row.value)]),
    );
  }

  async blogByHandle(handle: string): Promise<BlogRow | null> {
    const row = await this.query
      .table<Row>('blogs')
      .whereCondition(exactly('handle', handle))
      .whereNull('deleted_at')
      .first();

    return row ? toBlog(row) : null;
  }

  /**
   * A blog addressed by its handle IN ANOTHER LANGUAGE (**B62-004**).
   *
   * The fifth and last entity in the rollout, and the one whose handle is not
   * only its own address: it is a segment of every post URL underneath it. The
   * article reader below therefore accepts EITHER blog handle, and the fan-out
   * on the writing side keeps the old post addresses alive.
   *
   * A blog has no publication rule — it is visible because it exists, like a
   * collection — so `deleted_at IS NULL` is the whole of the source lookup's
   * condition and the whole of this one's.
   */
  async blogByTranslatedHandle(
    handle: string,
    locales: readonly string[],
  ): Promise<BlogRow | null> {
    if (locales.length === 0) return null;

    const row = await this.query
      .table<Row>('blogs', { alias: 'b' })
      .select(star('b'))
      .join(
        'blogs_translations',
        and(
          compare(col('t.store_id'), '=', col('b.store_id')),
          compare(col('t.owner_id'), '=', col('b.id')),
          compare(col('t.field'), '=', 'handle'),
          compare(col('t.status'), '=', 'published'),
          exactly('t.value', handle),
        ),
        't',
      )
      .whereIn('t.locale', [...locales])
      .whereNull('b.deleted_at')
      .first();

    return row ? toBlog(row) : null;
  }

  /** What this blog is called, per language, for `hreflang` (**B62-004**). */
  async handlesOfBlog(
    blogId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>> {
    if (locales.length === 0) return {};

    const rows = await this.query
      .table<Row>('blogs_translations')
      .select('locale', 'value')
      .where('owner_id', blogId)
      .where('field', 'handle')
      .where('status', 'published')
      .whereIn('locale', [...locales])
      .get();

    return Object.fromEntries(
      rows
        .filter((row) => String(row.value ?? '').trim() !== '')
        .map((row) => [String(row.locale), String(row.value)]),
    );
  }

  /**
   * An article, matched by its blog as well as its own handle.
   *
   * Both, because two blogs may legitimately have a post called
   * "spring-launch" — matching on the article handle alone would serve
   * whichever row came back first.
   */
  async articleByHandle(blogHandle: string, handle: string): Promise<ArticleRow | null> {
    const row = await this.query
      .table<Row>('blog_posts', { alias: 'a' })
      .select(star('a'))
      .join('blogs', compare(col('b.id'), '=', col('a.blog_id')), 'b')
      .whereCondition(exactly('b.handle', blogHandle))
      .whereCondition(exactly('a.handle', handle))
      .where('a.status', 'published')
      .whereCondition(LIVE_ARTICLE('a'))
      .whereNull('a.deleted_at')
      .first();
    return row ? toArticle(row) : null;
  }

  /** See the port. A new kind of content with a date of its own is asked about here too. */
  async nextVisibleAt(): Promise<Date | null> {
    const due = await Promise.all(['blog_posts', 'metaobject_entries'].map((table) =>
      this.query
        .table<Row>(table)
        .select('published_at')
        .where('status', 'published')
        .whereNull('deleted_at')
        // By the database's clock, which is the one that decides what is visible.
        .whereCondition(compare(col('published_at'), '>', sqlNow()))
        .orderBy('published_at', 'ASC')
        .first()));
    const times = due.flatMap((row) => (row ? [new Date(row.published_at as string).getTime()] : []));
    return times.length > 0 ? new Date(Math.min(...times)) : null;
  }

  /** See the port: no status and no date condition, by design, and by id only. */
  async savedContent(kind: PreviewableContent, id: string): Promise<SavedContent | null> {
    if (kind === 'page') {
      const row = await this.query.table<Row>('pages').where('id', id).whereNull('deleted_at').first();
      return row ? { kind, path: storefrontPaths.page(String(row.handle)), row: toPage(row) } : null;
    }
    if (kind === 'entry') {
      const row = await savedEntry(this.query, this.storeId(), id);
      // An entry of a type without pages has nowhere to be previewed.
      return row?.url ? { kind, path: row.url, row } : null;
    }
    const row = await this.query
      .table<Row>('blog_posts', { alias: 'a' })
      .select(star('a'), as(col('b.handle'), 'blog_handle'))
      .join('blogs', compare(col('b.id'), '=', col('a.blog_id')), 'b')
      .where('a.id', id)
      .whereNull('a.deleted_at')
      .whereNull('b.deleted_at')
      .first();
    if (!row) return null;
    const blogHandle = String(row.blog_handle);
    return {
      kind,
      blogHandle,
      path: storefrontPaths.blogPost(blogHandle, String(row.handle)),
      row: toArticle(row),
    };
  }

  changedSince(since: Date, surface: StorefrontSurface): Promise<boolean> {
    return changedSince(this.executor, this.dialect, since, surface);
  }

  /**
   * An article addressed by its POST handle in another language (**B61-004**).
   *
   * The blog segment is the blog's SOURCE handle, deliberately — see the
   * dual-handle decision. A blog offers only `title` for translation
   * (`BLOG_TRANSLATABLE_FIELDS`), so a translated blog handle cannot exist and
   * `/fr-ca/blogs/{blog}/{post}` carries one translated segment at most. When
   * blogs get their own address unit this reader gains a second lookup and
   * every post address under a renamed blog needs a 301; that cost belongs to
   * that batch and is written down rather than discovered.
   *
   * Every condition the source lookup carries is repeated — the blog's handle,
   * `a.status = 'published'`, `LIVE_ARTICLE('a')`, and both `deleted_at`
   * checks. **B61-002** is the whole reason: an article can be SCHEDULED, so a
   * translated address that forgot `LIVE_ARTICLE` would publish an embargoed
   * post early, in French, through a door the English address keeps shut until
   * the hour the merchant chose.
   */
  async articleByTranslatedHandle(
    blogHandle: string,
    handle: string,
    locales: readonly string[],
  ): Promise<ArticleRow | null> {
    if (locales.length === 0) return null;

    const row = await this.query
      .table<Row>('blog_posts', { alias: 'a' })
      .select(star('a'))
      .join('blogs', compare(col('b.id'), '=', col('a.blog_id')), 'b')
      .join(
        'blog_posts_translations',
        and(
          compare(col('t.store_id'), '=', col('a.store_id')),
          compare(col('t.owner_id'), '=', col('a.id')),
          compare(col('t.field'), '=', 'handle'),
          compare(col('t.status'), '=', 'published'),
          exactly('t.value', handle),
        ),
        't',
      )
      .whereIn('t.locale', [...locales])
      .whereCondition(exactly('b.handle', blogHandle))
      .where('a.status', 'published')
      .whereCondition(LIVE_ARTICLE('a'))
      .whereNull('a.deleted_at')
      .whereNull('b.deleted_at')
      .first();

    return row ? toArticle(row) : null;
  }

  /** What this post is called, per language, for `hreflang` (**B61-004**). */
  async handlesOfArticle(
    articleId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>> {
    if (locales.length === 0) return {};

    const rows = await this.query
      .table<Row>('blog_posts_translations')
      .select('locale', 'value')
      .where('owner_id', articleId)
      .where('field', 'handle')
      .where('status', 'published')
      .whereIn('locale', [...locales])
      .get();

    return Object.fromEntries(
      rows
        .filter((row) => String(row.value ?? '').trim() !== '')
        .map((row) => [String(row.locale), String(row.value)]),
    );
  }

  /**
   * Relations return promises through a synchronous signature.
   *
   * Drops read these while a template renders, and the engine awaits any
   * promise it is handed — verified before the drop layer was designed around
   * it. The alternative is loading every relation before rendering, which is
   * the eager behaviour the laziness exists to avoid.
   */
  variantsOfProduct(productId: string): readonly VariantRow[] {
    return this.query
      .table<Row>('product_variants')
      .where('product_id', productId)
      .whereNull('deleted_at')
      .orderBy('position', 'ASC')
      .get()
      .then((rows) => rows.map(toVariant)) as unknown as readonly VariantRow[];
  }

  /**
   * A product's images — from a table that does not exist yet.
   *
   * `product_images` is queried here and declared by no manifest, so it is
   * absent from the schema. Pages render today only because the reference theme
   * falls back to its placeholder graphic without ever awaiting this promise;
   * the query throws the moment anything actually reads `product.images`.
   *
   * Left as a query rather than as an empty array on purpose: returning `[]`
   * would make a missing feature look like a merchant with no photographs, and
   * the failure would then only appear once somebody uploaded one. A product
   * image entity on the catalogue manifest is the fix.
   */
  /**
   * The posts of one blog, newest first.
   *
   * Published-only and store-scoped in the SQL, for the same reason every other
   * storefront query is: this renders for an anonymous visitor and there is no
   * caller left to apply the filter.
   *
   * `published_at DESC` with the id as a tiebreak, so two posts published in
   * the same moment do not swap places between one request and the next — a
   * paginated list that reorders itself shows some posts twice and others never.
   */
  articlesOfBlog(blogId: string, tags: readonly string[] = []): readonly ArticleRow[] {
    const posts = this.query
      .table<Row>('blog_posts')
      .where('blog_id', blogId)
      .where('status', 'published')
      .whereCondition(LIVE_ARTICLE())
      .whereNull('deleted_at');

    // `/tagged/linen+care` is the posts with BOTH, so one condition per tag —
    // in the statement, or the limit below would cut before the filter.
    for (const tag of tags) {
      posts.whereCondition(
        exists(
          this.query
            .table<Row>('blog_posts_tags', { scope: 'none', alias: 't' })
            .select(col('t.id'))
            .where('t.store_id', this.storeId())
            .whereCondition(compare(col('t.owner_id'), '=', col('blog_posts.id')))
            .where('t.tag', tag),
        ),
      );
    }

    return posts
      .orderBy('published_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(250)
      .get()
      .then((rows) => rows.map(toArticle)) as unknown as readonly ArticleRow[];
  }

  /** One post's tags, for a theme that prints them. */
  tagsOfArticle(articleId: string): readonly string[] {
    return this.query
      .table<Row>('blog_posts_tags')
      .select('tag')
      .where('owner_id', articleId)
      .orderBy('tag', 'ASC')
      .get()
      .then((rows) => rows.map((row) => String(row.tag))) as unknown as readonly string[];
  }

  /** A blog's newest live posts with their tags, for its feed. */
  async feedArticles(blogId: string, limit: number): Promise<readonly ArticleRow[]> {
    const rows = await this.query
      .table<Row>('blog_posts')
      .where('blog_id', blogId)
      .where('status', 'published')
      .whereCondition(LIVE_ARTICLE())
      .whereNull('deleted_at')
      .orderBy('published_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(limit)
      .get();
    if (rows.length === 0) return [];

    const tagRows = await this.query
      .table<Row>('blog_posts_tags')
      .select('owner_id', 'tag')
      .whereIn('owner_id', rows.map((row) => String(row.id)))
      .orderBy('tag', 'ASC')
      .get();
    const byPost = new Map<string, string[]>();
    for (const row of tagRows) {
      const owner = String(row.owner_id);
      byPost.set(owner, [...(byPost.get(owner) ?? []), String(row.tag)]);
    }
    return rows.map((row) => ({ ...toArticle(row), tags: byPost.get(String(row.id)) ?? [] }));
  }

  async newestArticles(): Promise<readonly ArticleRow[]> {
    const rows = await this.query
      .table<Row>('blog_posts')
      .where('status', 'published')
      .whereCondition(LIVE_ARTICLE())
      .whereNull('deleted_at')
      .orderBy('published_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(NEWEST_ARTICLES)
      .get();
    return rows.map(toArticle);
  }

  async allBlogs(): Promise<readonly BlogRow[]> {
    const rows = await this.query
      .table<Row>('blogs')
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .orderBy('id', 'ASC')
      .limit(50)
      .get();
    return rows.map(toBlog);
  }

  currentHandle(kind: 'blog' | 'article' | 'page', handle: string): Promise<string | null> {
    return new SqlCurrentHandles(this.executor, this.dialect).of(kind, handle);
  }

  articleCountOfBlog(blogId: string): number {
    /**
     * The same predicate as the list, including the date.
     *
     * B25-002 was found on exactly this method: five article statements had the
     * visibility rule and the COUNT used for paging did not, so a blog
     * advertised a page that was not there. Sharing one `LIVE_ARTICLE`
     * condition is what makes them agree.
     */
    return this.query
      .table('blog_posts')
      .where('blog_id', blogId)
      .where('status', 'published')
      .whereCondition(LIVE_ARTICLE())
      .whereNull('deleted_at')
      .count() as unknown as number;
  }

  /**
   * The blog a post belongs to, which is where its URL comes from.
   *
   * Named for the caller rather than for the argument — the drop holds an
   * article and asks about its blog; that the article already carries the blog
   * id is an implementation detail of the row.
   */
  blogOfArticle(blogId: string): BlogRow | null {
    return this.query
      .table<Row>('blogs')
      .select('id', 'handle', 'title', 'comment_policy')
      .where('id', blogId)
      .whereNull('deleted_at')
      .first()
      .then((row) => {
      return row
        ? {
            id: String(row.id),
            handle: String(row.handle),
            title: String(row.title),
            commentPolicy: row.comment_policy as string | null,
          }
        : null;
    }) as unknown as BlogRow | null;
  }

  /**
   * Every tag used by a blog's published posts.
   *
   * Joined through the posts rather than read from a blog-level column,
   * because a tag exists only by being applied — a list kept separately drifts
   * the moment a post is deleted, and offers a filter that matches nothing.
   */
  tagsOfBlog(blogId: string): readonly string[] {
    return this.query
      .table<Row>('blog_posts_tags', { scope: 'none', alias: 't' })
      .distinct()
      .select(as(col('t.tag'), 'tag'))
      .join('blog_posts', compare(col('a.id'), '=', col('t.owner_id')), 'a')
      .where('t.store_id', this.storeId())
      .where('a.store_id', this.storeId())
      .where('a.blog_id', blogId)
      .where('a.status', 'published')
      .whereCondition(LIVE_ARTICLE('a'))
      .whereNull('a.deleted_at')
      .orderBy('t.tag', 'ASC')
      .get()
      .then((rows) => rows.map((row) => String(row.tag))) as unknown as readonly string[];
  }

  /**
   * The posts either side of this one.
   *
   * Read from the blog's ordered list rather than with two comparison queries.
   * `published_at > x` needs a tiebreak when two posts share a timestamp, and
   * getting that subtly wrong shows a "next" link that goes backwards — using
   * the same ordering the index uses means the arrows agree with the list.
   *
   * "Next" is the newer post, matching the order a blog index is read in.
   */
  async adjacentArticles(
    blogId: string,
    articleId: string,
  ): Promise<{ previous: ArticleRow | null; next: ArticleRow | null }> {
    const rows = await this.query
      .table<Row>('blog_posts')
      .where('blog_id', blogId)
      .where('status', 'published')
      .whereCondition(LIVE_ARTICLE())
      .whereNull('deleted_at')
      .orderBy('published_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(250)
      .get();

    const at = rows.findIndex((row) => String(row.id) === articleId);
    if (at === -1) return { previous: null, next: null };

    // Newest first, and `next` reads on down it: the next post is the OLDER
    // one, as themes written for the reference product expect.
    const previous = at > 0 ? rows[at - 1] : undefined;
    const next = at + 1 < rows.length ? rows[at + 1] : undefined;
    return {
      previous: previous ? toArticle(previous) : null,
      next: next ? toArticle(next) : null,
    };
  }

  imagesOfProduct(productId: string): readonly ImageRow[] {
    return this.query
      .table<Row>('product_images', { scope: 'none' })
      // The table is not on any manifest, so the adapter has no scope
      // declaration for it — the tenant is written here, as it always was.
      .where('store_id', this.storeId())
      .where('product_id', productId)
      .orderBy('position', 'ASC')
      .get()
      .then((rows) => rows.map(toImage)) as unknown as readonly ImageRow[];
  }

  /**
   * Products worth showing beside this one.
   *
   * "Same product type, else same vendor, else anything recent", ranked in that
   * order by a CASE rather than by three queries — one round trip, and the
   * ordering is the ranking.
   *
   * Deliberately naive, and worth being honest about: it is not personalised,
   * it does not learn, and it has no idea what sells together. It is the
   * difference between a product page with an empty carousel and one with a
   * plausible row of products, which is the whole gap that matters today. A
   * real recommender replaces this function and nothing else.
   */
  async recommendedProducts(productId: string, limit: number): Promise<readonly ProductRow[]> {
    /**
     * Built through a `Binder`, because this statement names the same two
     * values four times.
     *
     * Written with positional helpers first — `p(1)` for the store twice and
     * `p(2)` for the product twice — which produced four `?` and two values.
     * On Postgres that is correct, because `$1` names a value; on MySQL every
     * `?` takes the NEXT one, so the statement was two parameters short and
     * failed to parse.
     *
     * Then, using `Binder` but calling `add` into NAMED CONSTS above the
     * statement, the count matched and the order did not: the first `?` in the
     * text was the product and the first value added was the store, so the join
     * compared a product id to a store id and matched nothing. No error — an
     * empty carousel.
     *
     * So the calls are inlined where the placeholders appear. Order is then a
     * property of the text rather than something to keep in step by hand, which
     * is the only version of this that stays correct.
     */
    const storeId = this.storeId();
    const capped = Math.max(1, Math.min(Math.floor(limit), 50));

    /**
     * The ranking is the ordering, expressed rather than written.
     *
     * The comment this replaces recorded two ways the hand-built version went
     * wrong: a placeholder count that did not match, and then a count that
     * matched while the ORDER did not — the first `?` in the text was the
     * product and the first value added was the store, so the join compared a
     * product id to a store id and matched nothing. No error; an empty
     * carousel. There is no order to keep in step now.
     */
    const rank = caseWhen(
      [
        {
          when: and(
            compare(col('p.product_type'), '=', col('s.product_type')),
            isNotNull(col('s.product_type')),
            compare(col('s.product_type'), '<>', ''),
          ),
          then: 0,
        },
        {
          when: and(
            compare(col('p.vendor'), '=', col('s.vendor')),
            isNotNull(col('s.vendor')),
            compare(col('s.vendor'), '<>', ''),
          ),
          then: 1,
        },
      ],
      2,
    );

    const rows = await this.query
      .table<Row>('products', { scope: 'none', alias: 'p' })
      .select(star('p'), as(rank, 'rank_order'))
      .join(
        'products',
        and(compare(col('s.id'), '=', productId), compare(col('s.store_id'), '=', storeId)),
        's',
      )
      .where('p.store_id', storeId)
      .where('p.id', '<>', productId)
      .where('p.status', 'active')
      .whereNull('p.deleted_at')
      .orderByAlias('rank_order', 'ASC')
      .orderBy('p.created_at', 'DESC')
      .limit(capped)
      .get();

    return rows.map(toProduct);
  }

  /**
   * Where one variant can be collected.
   *
   * Joined from the location side rather than the stock side, so a shop that
   * takes collections and has none of this variant still APPEARS — marked
   * unavailable. A theme shows "not available at Camden" beside the shops that
   * do have it, and dropping the row entirely would leave a customer wondering
   * whether their nearest shop was ever an option.
   *
   * Archived locations are excluded outright: a shop that has closed is not an
   * option a customer should be offered at all.
   */
  availabilitiesOfVariant(variantId: string): readonly StoreAvailabilityRow[] {
    /**
     * The stock join is LEFT and carries the variant on its OWN condition.
     *
     * Move `v.variant_id` into the WHERE and the join turns inner: a shop that
     * takes collections and holds none of this variant vanishes, and a customer
     * is left wondering whether their nearest shop was ever an option. It shows
     * as unavailable instead, which is the true answer.
     */
    return this.query
      .table<Row>('locations', { alias: 'l' })
      .select(
        as(col('l.id'), 'location_id'),
        as(col('l.name'), 'location_name'),
        as(col('l.address'), 'location_address'),
        as(col('l.country_code'), 'country_code'),
        as(col('l.pickup_enabled'), 'pickup_enabled'),
        as(col('l.pickup_time'), 'pickup_time'),
        as(
          sub(coalesce(col('v.on_hand'), 0), coalesce(col('v.committed'), 0)),
          'sellable',
        ),
      )
      .leftJoin(
        'inventory_levels',
        and(
          compare(col('v.location_id'), '=', col('l.id')),
          compare(col('v.variant_id'), '=', variantId),
          isNull(col('v.deleted_at')),
        ),
        'v',
      )
      .whereNull('l.deleted_at')
      // A shop that has closed is not an option a customer should be offered.
      .whereNull('l.archived_at')
      .orderBy('l.name', 'ASC')
      .get()
      .then((rows) =>

      rows.map((row) => ({
        // Sellable stock, not on-hand: a unit already promised to somebody
        // else's order is not one a customer can collect today.
        available: Number(row.sellable ?? 0) > 0,
        pickUpEnabled: row.pickup_enabled === 1 || row.pickup_enabled === true,
        pickUpTime: (row.pickup_time as string | null) ?? null,
        location: {
          id: String(row.location_id),
          name: String(row.location_name ?? ''),
          address: (row.location_address as string | null) ?? null,
          countryCode: (row.country_code as string | null) ?? null,
        },
      })),
    ) as unknown as readonly StoreAvailabilityRow[];
  }

  /**
   * What a shopper typing this is probably looking for.
   *
   * Four queries in parallel rather than four in sequence: this runs on every
   * keystroke, so the wait is the SLOWEST of them rather than their sum.
   *
   * Matched with `LIKE '%term%'`, which is honest to name as the limitation it
   * is — a leading wildcard cannot use an index, so this reads the table. It is
   * right for a store with hundreds of products and wrong for one with
   * hundreds of thousands, where the answer is a real index rather than a
   * cleverer query. Every result is published-only, because a search box is a
   * handle oracle otherwise: a shopper could discover a draft product by
   * guessing at its name.
   */
  async search(
    terms: string,
    limit: number,
    kinds?: readonly SearchKind[],
    locales: readonly string[] = [],
  ): Promise<SearchResults> {
    /**
     * The term's own wildcards are escaped.
     *
     * A shopper searching for `50%` means the characters. Unescaped, the `%` is
     * "anything after 50" and the search quietly returns the catalogue — which
     * looks like a working search returning too much rather than like a bug.
     */
    const term = escapeLikeTerm(terms);
    const cap = Math.max(1, Math.min(Math.floor(limit), 20));

    /**
     * One helper, because the four searches differ only in table, columns and
     * what "published" means for that table.
     *
     * `LIKE '%term%'` is honest to name as the limitation it is: a leading
     * wildcard cannot use an index, so this reads the table. Right for a store
     * with hundreds of products, wrong for one with hundreds of thousands,
     * where the answer is a real index rather than a cleverer query.
     */
    const find = <T>(
      kind: SearchKind,
      table: string,
      columns: readonly string[],
      published: readonly SqlCondition[],
      map: (row: Row) => T,
      /** What a reader of another language sees instead. */
      translations: TranslationTable,
      written?: { readonly text: readonly string[]; readonly tags?: string },
    ): Promise<T[]> => {
      // A kind the store does not have is not queried, because on an install
      // without that module its table does not exist.
      if (kinds && !kinds.includes(kind)) return Promise.resolve([]);

      const matching = (condition: SqlCondition, most: number): Promise<Row[]> => {
        const search = this.query
          .table<Row>(table)
          .whereNull('deleted_at')
          .whereCondition(condition)
          .orderBy('title', 'ASC')
          .limit(most);
        for (const rule of published) search.whereCondition(rule);
        return search.get() as Promise<Row[]>;
      };

      /** Published, in a language this reader is shown: a translator's draft finds nothing. */
      const translated = (fields: readonly string[]): readonly SqlCondition[] =>
        locales.length === 0
          ? []
          : [
              exists(
                this.query
                  .table<Row>(translations, { scope: 'none', alias: 'said' })
                  .select(col('said.id'))
                  .where('said.store_id', this.storeId())
                  .whereCondition(compare(col('said.owner_id'), '=', col(`${table}.id`)))
                  .whereIn('said.field', [...fields])
                  .whereIn('said.locale', [...locales])
                  .where('said.status', 'published')
                  .whereCondition(contains('said.value', term)),
              ),
            ];

      const names = [
        ...columns.map((column) => contains(column, term)),
        ...translated(columns.filter((column) => column !== 'vendor')),
      ];
      if (written?.tags) {
        names.push(
          exists(
            this.query
              .table<Row>(written.tags, { scope: 'none', alias: 't' })
              .select(col('t.id'))
              .where('t.store_id', this.storeId())
              .whereCondition(compare(col('t.owner_id'), '=', col(`${table}.id`)))
              .whereCondition(contains('t.tag', term)),
          ),
        );
      }

      return matching(or(...names), cap).then(async (named) => {
        if (!written || named.length >= cap) return named.map(map);
        /**
         * Then what only the text says, after what is called that.
         *
         * The statement narrows and `mentions` decides, because a body is
         * markup and SQL would find "strong" in every bold word. Reading a few
         * times the room left is what that costs.
         */
        const shown = new Set(named.map((row) => String(row.id)));
        const said = (
          await matching(
            or(...written.text.map((column) => contains(column, term)), ...translated(written.text)),
            cap * 4,
          )
        ).filter((row) => !shown.has(String(row.id)));
        const spoken = await this.translationsOfEntity(
          translations,
          said.map((row) => String(row.id)),
          locales,
        );
        const more = said.filter(
          (row) =>
            written.text.some((column) => mentions(String(row[column] ?? ''), terms)) ||
            spoken.some(
              (text) =>
                text.ownerId === String(row.id) &&
                text.status === 'published' &&
                written.text.includes(text.field) &&
                mentions(text.value, terms),
            ),
        );
        return [...named, ...more].slice(0, cap).map(map);
      });
    };

    const products = find(
      'products',
      'products',
      ['title', 'handle', 'vendor'],
      [compare(col('status'), '=', 'active')],
      toProduct,
      'products_translations',
    );

    const collections = find('collections', 'collections', ['title', 'handle'], [], (row) => ({
      id: String(row.id),
      handle: String(row.handle),
      title: String(row.title),
      description: (row.description as string | null) ?? null,
      imageId: null,
    }), 'collections_translations');

    const pages = find(
      'pages',
      'pages',
      ['title', 'handle'],
      [compare(col('status'), '=', 'published')],
      (row) => ({
        id: String(row.id),
        handle: String(row.handle),
        title: String(row.title),
        body: (row.body as string | null) ?? null,
      }),
      'pages_translations',
      { text: ['body'] },
    );

    // A search result is a public page, so the same visibility rule applies:
    // a scheduled post must not be findable before it is readable.
    const articles = find(
      'articles',
      'blog_posts',
      ['title', 'handle'],
      [compare(col('status'), '=', 'published'), LIVE_ARTICLE()],
      toArticle,
      'blog_posts_translations',
      { text: ['excerpt', 'body'], tags: 'blog_posts_tags' },
    );

    const entries =
      kinds && !kinds.includes('entries') ? [] : entriesSaying(this.query, this.storeId(), terms, cap, locales);

    const [foundProducts, foundCollections, foundPages, foundArticles, foundEntries] = await Promise.all([
      products, collections, pages, articles, entries,
    ]);

    return {
      products: foundProducts,
      collections: foundCollections,
      pages: foundPages,
      articles: foundArticles,
      entries: foundEntries,
      // Nothing records what people search for yet, so there is nothing to
      // suggest. Present because the theme counts it.
      queries: [],
    };
  }

  productsOfCollection(
    collectionId: string,
    criteria: FilterCriteria = NO_FILTERS,
    sort: string = DEFAULT_SORT,
  ): readonly ProductRow[] {
    /**
     * The automatic collection is the whole catalogue, so there is no join.
     *
     * Its id is the handle rather than a row's, because there is no row — see
     * `domain/all-products.ts`.
     */
    return this.membersOf(collectionId, false, criteria, sort).then((rows) =>
      rows.map(toProduct),
    ) as unknown as readonly ProductRow[];
  }

  productCountOfCollection(
    collectionId: string,
    criteria: FilterCriteria = NO_FILTERS,
  ): number {
    return this.membersOf(collectionId, true, criteria).then(
      (rows) => rows.length,
    ) as unknown as number;
  }

  /**
   * The products in a collection, however that collection decides.
   *
   * There is no join table. A collection carries its own membership: a manual
   * one lists product ids, an automated one carries conditions — and this
   * previously queried a `collection_products` table that has never existed in
   * any migration, so every real collection page threw. It stayed hidden
   * because the only collection anything rendered was the automatic
   * "all products" one above, which never reaches here.
   *
   * The conditions become SQL rather than a filter over every product, because
   * the alternative is loading the catalogue into memory to render one page.
   * The translation mirrors `matchesCondition` in the catalog's domain exactly,
   * including its unhappy paths — an operator that makes no sense for a field
   * matches nothing there, and must match nothing here, or the storefront shows
   * a different collection than the admin does.
   *
   * `countOnly` skips the row bodies; the caller needs a number, and a
   * collection of 250 products should not serialise 250 rows to produce it.
   */
  private async membersOf(
    collectionId: string,
    countOnly: boolean,
    criteria: FilterCriteria = NO_FILTERS,
    sort: string = DEFAULT_SORT,
  ): Promise<Row[]> {
    const collection = await this.collectionRule(collectionId);
    if (!collection) return [];

    const membership = this.membershipWhere(collection);
    if (!membership) return [];

    /**
     * The comment this replaces recorded a real bug: a value added out of text
     * order was silently given to the wrong placeholder, the count still
     * matched, nothing threw, and the query compared a product id to a store id
     * and returned nothing. There is no order to keep in step now.
     */
    const query = this.query
      .table<Row>('products', { scope: 'none', alias: 'p' })
      .select(countOnly ? col('p.id') : star('p'))
      .where('p.store_id', this.storeId())
      .where('p.status', 'active')
      .whereNull('p.deleted_at')
      .limit(250);

    for (const condition of [...membership, ...this.criteriaWhere(criteria)]) {
      query.whereCondition(condition);
    }
    for (const ordering of this.orderBy(sort)) {
      if (typeof ordering.value === 'string') query.orderBy(ordering.value, ordering.direction);
      else query.orderByExpression(ordering.value, ordering.direction);
    }

    const rows = await query.get();

    /**
     * A manual collection is ordered by the merchant, and that order lives in
     * the id array rather than in any column — so it cannot be an ORDER BY
     * without `FIELD()`/`array_position`, which differ by dialect. Sorting the
     * page of rows we already hold costs nothing and works on both.
     *
     * Only when the shopper has not chosen an order of their own: "price, low
     * to high" must mean that, not the merchant's order re-applied on top.
     */
    if (collection.isManual && !countOnly && sort === DEFAULT_SORT) {
      const position = new Map(collection.productIds.map((id, index) => [id, index]));
      rows.sort((a, b) => (position.get(String(a.id)) ?? 0) - (position.get(String(b.id)) ?? 0));
    }

    return rows;
  }

  /**
   * The filters a shopper can apply to this collection, with live counts.
   *
   * One query per facet, each counting the collection's products with every
   * OTHER active filter applied but not its own — see `criteriaWhere`. Four
   * queries rather than one grouped monster because the dimensions have
   * different shapes (a tag lives in another table, a price is a range), and a
   * single query that produced all of them would be unreadable and no faster.
   *
   * A facet with one value is dropped. "Vendor: Acme (12)" beside a collection
   * where every product is by Acme is a control that cannot change anything.
   */
  async facetsOfCollection(
    collectionId: string,
    criteria: FilterCriteria,
  ): Promise<readonly FilterRow[]> {
    const collection = await this.collectionRule(collectionId);
    if (!collection) return [];

    const [types, vendors, tags, price] = await Promise.all([
      this.facetCounts(collection, criteria, 'productType', 'product_type'),
      this.facetCounts(collection, criteria, 'vendor', 'vendor'),
      this.tagCounts(collection, criteria),
      this.priceRange(collection, criteria),
    ]);

    const filters: FilterRow[] = [];

    const listFacet = (
      label: string,
      param: string,
      counted: readonly { value: string; count: number }[],
      active: readonly string[],
    ): void => {
      if (counted.length < 2) return;
      const chosen = new Set(active.map((value) => value.toLowerCase()));
      filters.push({
        label,
        param,
        filterType: 'list',
        values: counted.map((entry) => ({
          value: entry.value,
          label: entry.value,
          count: entry.count,
          active: chosen.has(entry.value.toLowerCase()),
          param,
        })),
      });
    };

    listFacet('Type', FILTER_PARAMS.productType, types, criteria.productTypes);
    listFacet('Vendor', FILTER_PARAMS.vendor, vendors, criteria.vendors);
    listFacet('Tag', FILTER_PARAMS.tag, tags, criteria.tags);

    /**
     * The price range spans the collection, not the current selection.
     *
     * A slider whose ends move as you drag it cannot be dragged back — the
     * bounds have to be the range that exists, with the shopper's own choice
     * shown as the handles inside it.
     */
    if (price && price.max > price.min) {
      filters.push({
        label: 'Price',
        param: FILTER_PARAMS.priceMin,
        filterType: 'price_range',
        values: [],
        // The shopper's own handles, which are absent until they move one —
        // distinct from the bounds below, which always exist.
        minValue: criteria.priceMin,
        maxValue: criteria.priceMax,
        rangeMin: price.min,
        rangeMax: price.max,
      });
    }

    return filters;
  }

  /**
   * How many products a visitor could reach.
   *
   * Active only. A count that included drafts would tell a shopper how many
   * products they are not allowed to see, which is both wrong and a leak.
   */
  productCount(): number {
    return this.query
      .table('products')
      .where('status', 'active')
      .whereNull('deleted_at')
      .count() as unknown as number;
  }

  /**
   * How many collections there are.
   *
   * Collections carry no status column — a collection is visible when it
   * exists — so this filters on deletion alone rather than inventing a
   * publication rule the admin does not have.
   */
  collectionCount(): number {
    return this.query
      .table('collections')
      .whereNull('deleted_at')
      .count() as unknown as number;
  }

  productTypes(): readonly string[] {
    return this.distinctColumn('product_type') as unknown as readonly string[];
  }

  productVendors(): readonly string[] {
    return this.distinctColumn('vendor') as unknown as readonly string[];
  }

  /**
   * One column's distinct values across the store's visible products.
   *
   * Blanks are dropped rather than returned as an empty entry: a product with
   * no vendor is not a vendor whose name is "", and a theme rendering these as
   * links would draw one pointing nowhere.
   */
  private distinctColumn(column: string): Promise<string[]> {
    return this.query
      .table<Row>('products')
      .distinct()
      .select(as(col(column), 'value'))
      .where('status', 'active')
      .whereNull('deleted_at')
      .whereNotNull(column)
      .whereCondition(compare(col(column), '<>', ''))
      .orderByAlias('value', 'ASC')
      .get()
      .then((rows) => rows.map((row) => String(row.value)));
  }

  productTypesOfCollection(collectionId: string): readonly string[] {
    return this.distinctInCollection(collectionId, 'product_type') as unknown as readonly string[];
  }

  productVendorsOfCollection(collectionId: string): readonly string[] {
    return this.distinctInCollection(collectionId, 'vendor') as unknown as readonly string[];
  }

  /**
   * The same, through a collection's membership rule.
   *
   * Reuses the facet counter rather than repeating the membership SQL — these
   * are the facet's own values with the counts thrown away, and a second
   * implementation would be a second thing to get wrong when membership
   * changes. Unfiltered on purpose: `collection.all_vendors` means every vendor
   * in the collection, not the ones left after a shopper has ticked something.
   */
  private async distinctInCollection(collectionId: string, column: string): Promise<string[]> {
    const collection = await this.collectionRule(collectionId);
    if (!collection) return [];

    const counted = await this.facetCounts(
      collection,
      NO_FILTERS,
      column === 'vendor' ? 'vendor' : 'productType',
      column,
    );
    return counted.map((entry) => entry.value);
  }

  /**
   * Which collections hold this product.
   *
   * The reverse of the membership question, and it has no reverse index:
   * membership is a JSON array on manual collections and a set of conditions on
   * automated ones, so neither can be looked up from the product side.
   *
   * Both kinds are answered, which is the point — checking only the manual ones
   * would be quietly wrong on exactly the stores that use automation most, and
   * a breadcrumb that omits half a catalogue's collections is worse than none.
   * Manual membership is decided in memory from the ids already loaded;
   * automated membership becomes one query that asks all of them at once, so
   * the cost is two round trips rather than one per collection.
   */
  /**
   * The metafields of one record that a storefront may show.
   *
   * An INNER JOIN onto the definitions, and that join is the security control:
   * a value whose definition is missing, or whose definition has not granted
   * `public_read`, cannot come back at all. Written this way round on purpose —
   * a LEFT JOIN with a filter afterwards is one edit away from leaking
   * everything, and the thing being leaked is a merchant's cost prices and
   * supplier names.
   *
   * Grouped `namespace -> key -> { type, value }` because that is the path a
   * theme reads: `product.metafields.information.directions.value`.
   */
  async metafieldsOf(ownerEntity: string, ownerId: string): Promise<MetafieldTree> {
    const table = METAFIELD_TABLES[ownerEntity];
    // An owner kind with no side table is not an error to report to a visitor;
    // it is simply a record that cannot carry custom data.
    if (!table) return {};

    /**
     * `storefront_access = 'public_read'` is on the JOIN, and it is the whole
     * point: a metafield a merchant marked private must not reach a template.
     * The definition side decides visibility; the value side only stores it.
     */
    const rows = await this.query
      .table<Row>(table, { scope: 'none', alias: 'm' })
      .select(
        as(col('m.namespace'), 'namespace'),
        as(col('m.metafield_key'), 'metafield_key'),
        as(col('m.value'), 'value'),
        as(col('d.value_type'), 'value_type'),
      )
      .join(
        'metafield_definitions',
        and(
          compare(col('d.store_id'), '=', col('m.store_id')),
          compare(col('d.owner_entity'), '=', ownerEntity),
          compare(col('d.namespace'), '=', col('m.namespace')),
          compare(col('d.metafield_key'), '=', col('m.metafield_key')),
          // A value belongs to the definition it was written for. One left by an
          // earlier definition of the same name may be of another kind.
          or(isNull(col('m.definition_id')), compare(col('m.definition_id'), '=', col('d.id'))),
          compare(col('d.storefront_access'), '=', 'public_read'),
          isNull(col('d.deleted_at')),
        ),
        'd',
      )
      .where('m.store_id', this.storeId())
      .where('m.owner_id', ownerId)
      .get();

    const tree: Record<string, Record<string, MetafieldRow>> = {};
    for (const row of rows) {
      const namespace = String(row.namespace ?? '');
      const key = String(row.metafield_key ?? '');
      if (namespace === '' || key === '') continue;
      (tree[namespace] ??= {})[key] = {
        namespace,
        key,
        type: String(row.value_type ?? 'single_line_text_field'),
        value: metafieldValue(row.value, String(row.value_type ?? '')),
      };
    }
    return tree;
  }

  publishedEntries(ids: readonly string[]) {
    return publishedEntries(this.query, this.storeId(), ids);
  }

  async referencedPages(ids: readonly string[]): Promise<readonly PageRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.query
      .table<Row>('pages')
      .whereIn('id', [...ids])
      .where('status', 'published')
      .whereNull('deleted_at')
      .get();
    return rows.map(toPage);
  }

  async referencedArticles(ids: readonly string[]): Promise<readonly ArticleRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.query
      .table<Row>('blog_posts')
      .whereIn('id', [...ids])
      .where('status', 'published')
      .whereCondition(LIVE_ARTICLE())
      .whereNull('deleted_at')
      .get();
    return rows.map(toArticle);
  }

  async referencedBlogs(ids: readonly string[]): Promise<readonly BlogRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.query.table<Row>('blogs').whereIn('id', [...ids]).whereNull('deleted_at').get();
    return rows.map(toBlog);
  }

  idsNamed(kind: NamedKind, names: readonly string[]) {
    return idsNamed(this.query, this.storeId(), kind, names);
  }

  contentTypeAt(address: string) {
    return typeAt(this.query, this.storeId(), address);
  }

  contentTypeNamed(type: string) {
    return typeNamed(this.query, this.storeId(), type);
  }

  entryAt(typeId: string, handle: string) {
    return entryAt(this.query, this.storeId(), typeId, handle);
  }

  entryByTranslatedHandle(typeId: string, handle: string, locales: readonly string[]) {
    return entryTranslatedAs(this.query, this.storeId(), typeId, handle, locales);
  }

  async handlesOfEntry(entryId: string, locales: readonly string[]): Promise<Readonly<Record<string, string>>> {
    if (locales.length === 0) return {};
    const rows = await this.handlesFrom('metaobject_entries_translations', [entryId], locales);
    return Object.fromEntries(
      rows.map((row) => [String(row.locale), String(row.value ?? '').trim()]).filter(([, handle]) => handle !== ''),
    );
  }

  entriesOf(typeId: string, slice: EntrySlice) {
    return entriesOf(this.query, this.storeId(), typeId, slice);
  }

  libraryFiles(ids: readonly string[]) {
    return libraryFiles(this.query, this.storeId(), ids, this.fileUrl);
  }

  /**
   * What these products say in another language (**B52-005**).
   *
   * One query for a whole page's products rather than one per card: a
   * collection of forty renders forty titles, and forty round trips to show one
   * page is how a translated storefront becomes slower than an untranslated
   * one and gets turned off.
   *
   * The whole fallback CHAIN is fetched, not one locale — `fr-CA` falls back to
   * `fr` before it falls back to the source — and `resolveTranslation` in core
   * decides which record wins. Doing that here in SQL would be a second
   * implementation of a rule the toolkit already owns.
   *
   * `status` is not filtered here for the same reason: core returns published
   * records only, and a filter in both places is one that can disagree with
   * itself.
   */
  async translationsOfProducts(
    ownerIds: readonly string[],
    locales: readonly string[],
  ): Promise<readonly ProductTranslationRow[]> {
    if (ownerIds.length === 0 || locales.length === 0) return [];
    return this.rowsFrom(this.query.table<Row>('products_translations'), ownerIds, locales);
  }

  /**
   * The same read for a collection, a page or an article (**B53-005**).
   *
   * The table is named LITERALLY in each branch rather than passed through as a
   * string, and that is not style: the storefront's scoped-table declaration is
   * checked by reading this file (**B31-002**), and a name that only appears as
   * a parameter is a table the check cannot see. A `switch` over a closed union
   * keeps one row-mapping implementation and leaves every table visible to the
   * rule that guarantees the tenant predicate is injected.
   */
  async translationsOfEntity(
    table: TranslationTable,
    ownerIds: readonly string[],
    locales: readonly string[],
  ): Promise<readonly ProductTranslationRow[]> {
    if (ownerIds.length === 0 || locales.length === 0) return [];

    switch (table) {
      case 'collections_translations':
        return this.rowsFrom(this.query.table<Row>('collections_translations'), ownerIds, locales);
      case 'pages_translations':
        return this.rowsFrom(this.query.table<Row>('pages_translations'), ownerIds, locales);
      case 'blog_posts_translations':
        return this.rowsFrom(this.query.table<Row>('blog_posts_translations'), ownerIds, locales);
      case 'blogs_translations':
        return this.rowsFrom(this.query.table<Row>('blogs_translations'), ownerIds, locales);
      case 'policies_translations':
        return this.rowsFrom(this.query.table<Row>('policies_translations'), ownerIds, locales);
      case 'metaobject_entries_translations':
        return this.rowsFrom(this.query.table<Row>('metaobject_entries_translations'), ownerIds, locales);
      case 'metaobject_definitions_translations':
        return this.rowsFrom(this.query.table<Row>('metaobject_definitions_translations'), ownerIds, locales);
      default:
        return this.rowsFrom(this.query.table<Row>('products_translations'), ownerIds, locales);
    }
  }

  /**
   * One query for a whole page's records rather than one per card.
   *
   * The whole fallback CHAIN is fetched, not one locale — `fr-CA` falls back to
   * `fr` before it falls back to the source — and `resolveTranslation` in core
   * decides which record wins. Doing that here in SQL would be a second
   * implementation of a rule the toolkit already owns, and `status` is left to
   * core for the same reason.
   */
  private async rowsFrom(
    builder: ReturnType<Query['table']>,
    ownerIds: readonly string[],
    locales: readonly string[],
  ): Promise<readonly ProductTranslationRow[]> {
    const rows = await builder
      .select('owner_id', 'field', 'locale', 'value', 'status', 'outdated')
      .whereIn('owner_id', [...ownerIds])
      .whereIn('locale', [...locales])
      .get();

    return rows.map((row) => ({
      ownerId: String(row.owner_id),
      field: String(row.field),
      locale: String(row.locale),
      value: String(row.value ?? ''),
      status: String(row.status ?? 'published'),
      outdated: Boolean(row.outdated),
    }));
  }

  /**
   * A store's policies, keyed by kind.
   *
   * A policy with no body is left out entirely. Themes link a policy from the
   * footer and from a product page, and an unwritten one appearing as a link to
   * an empty page is worse than it simply not being offered — so "not written"
   * and "not present" are deliberately the same thing here.
   */
  async policies(): Promise<Readonly<Record<string, PolicyRow>>> {
    const rows = await this.query
      .table<Row>('policies')
      .whereNull('deleted_at')
      .get();

    const byKind: Record<string, PolicyRow> = {};
    for (const row of rows) {
      const body = (row.body as string | null) ?? '';
      if (body.trim() === '') continue;
      byKind[String(row.policy_type ?? '')] = toPolicy(row);
    }
    return byKind;
  }

  async policyByHandle(handle: string): Promise<PolicyRow | null> {
    const row = await this.query
      .table<Row>('policies')
      .where('handle', handle)
      .whereNull('deleted_at')
      .first();
    // An unwritten policy is not a page: it 404s rather than rendering blank.
    if (!row || String((row.body as string | null) ?? '').trim() === '') return null;
    return toPolicy(row);
  }

  collectionsOfProduct(productId: string): readonly CollectionRow[] {
    return this.collectionsHolding(productId) as unknown as readonly CollectionRow[];
  }

  private async collectionsHolding(productId: string): Promise<CollectionRow[]> {
    const rows = await this.query
      .table<Row>('collections')
      .select(
        'id', 'handle', 'title', 'description', 'updated_at',
        'type', 'match', 'conditions', 'exclusions', 'product_ids',
      )
      .whereNull('deleted_at')
      .orderBy('title', 'ASC')
      .limit(250)
      .get();

    const toRow = (row: Row): CollectionRow => ({
      id: String(row.id),
      handle: String(row.handle),
      title: String(row.title),
      description: (row.description as string | null) ?? null,
      updatedAt: (row.updated_at as string | null) ?? null,
    });

    const held: CollectionRow[] = [];
    const automated: Row[] = [];

    for (const row of rows) {
      if (String(row.type ?? 'manual') !== 'automated') {
        if (parseIdList(row.product_ids).includes(productId)) held.push(toRow(row));
        continue;
      }
      automated.push(row);
    }

    if (automated.length === 0) return held;

    /**
     * Every automated collection asked in ONE statement — as a row of flags.
     *
     * This was a `UNION ALL` of one branch per collection, and the comment it
     * carried recorded the same failure four times over: a value added out of
     * text order made every branch compare a product id to a collection id,
     * match nothing, and throw nothing.
     *
     * A single row with one `CASE` per collection says the same thing with
     * vocabulary the adapter already has, keeps the one round trip the UNION
     * existed for, and has no order for anybody to get wrong. The flags come
     * back positionally, which is why each is aliased by index.
     */
    const asked: Row[] = [];
    const query = this.query
      .table<Row>('products', { scope: 'none', alias: 'p' })
      .where('p.store_id', this.storeId())
      .where('p.id', productId)
      .where('p.status', 'active')
      .whereNull('p.deleted_at');

    const flags: { expression: ReturnType<typeof caseWhen>; alias: string }[] = [];
    for (const row of automated) {
      const conditions = parseConditions(row.conditions);
      // No conditions selects nothing, exactly as membership does.
      if (conditions.length === 0) continue;

      const matched = conditions.map((condition) => this.predicateFor(condition));
      const rule: SqlCondition[] = [
        String(row.match ?? 'all') === 'any' ? or(...matched) : and(...matched),
      ];
      for (const exclusion of parseConditions(row.exclusions)) {
        rule.push(not(this.predicateFor(exclusion)));
      }

      const alias = `c${asked.length}`;
      asked.push(row);
      flags.push({ expression: caseWhen([{ when: and(...rule), then: 1 }], 0), alias });
    }

    if (flags.length === 0) return held;
    query.select(...flags.map((flag) => as(flag.expression, flag.alias)));

    const answer = (await query.get())[0];
    if (!answer) return held;

    asked.forEach((row, index) => {
      if (Number(answer[`c${index}`] ?? 0) === 1) held.push(toRow(row));
    });

    return held;
  }

  async draftRequest(token: string | null): Promise<CartRow> {
    const shop = await this.shop();
    const empty: CartRow = { items: [], currency: shop.currency };
    if (!isRequestToken(token)) return empty;

    const request = await this.draftRow(token);
    if (!request) return empty;

    /**
     * The product and variant come back with the line.
     *
     * A cart row prints the product's title and link and the variant's
     * options, and loading each product separately would be one query per line
     * on the one page where a shopper is waiting on a decision already made.
     */
    const rows = await this.query
      .table<Row>('request_lines', { alias: 'l' })
      .select(
        star('l'),
        as(col('p.handle'), 'product_handle'),
        as(col('p.vendor'), 'vendor'),
        as(col('p.option_names'), 'option_names'),
        as(col('v.option_values'), 'option_values'),
        as(col('v.compare_at_price_amount_minor'), 'compare_at_price'),
        as(col('v.unit_quantity_value'), 'unit_quantity_value'),
        as(col('v.unit_quantity_unit'), 'unit_quantity_unit'),
        as(col('v.unit_reference_value'), 'unit_reference_value'),
        as(col('v.unit_reference_unit'), 'unit_reference_unit'),
      )
      .leftJoin('products', compare(col('p.id'), '=', col('l.product_id')), 'p')
      .leftJoin('product_variants', compare(col('v.id'), '=', col('l.variant_id')), 'v')
      .where('l.request_id', String(request.id))
      .whereNull('l.deleted_at')
      .orderBy('l.position', 'ASC')
      .orderBy('l.id', 'ASC')
      .get();

    return {
      items: rows.map((row) => ({
        id: String(row.id),
        productId: String(row.product_id ?? ''),
        variantId: String(row.variant_id ?? ''),
        title: String(row.title ?? ''),
        quantity: Number(row.quantity ?? 0),
        // The price as it was when the line was added, not today's. A shopper
        // returning to a week-old list should see what they were quoted.
        unitPriceMinor: (row.list_price_amount_minor as string | number | null) ?? 0,
        sku: (row.sku as string | null) ?? null,
        vendor: (row.vendor as string | null) ?? null,
        url: row.product_handle ? `/products/${String(row.product_handle)}` : null,
        productHandle: (row.product_handle as string | null) ?? null,
        optionValues: parseStringList(row.option_values),
        optionNames: parseStringList(row.option_names),
        compareAtPriceMinor: (row.compare_at_price as string | number | null) ?? null,
        unitQuantityValue: (row.unit_quantity_value as number | string | null) ?? null,
        unitQuantityUnit: (row.unit_quantity_unit as string | null) ?? null,
        unitReferenceValue: (row.unit_reference_value as number | string | null) ?? null,
        unitReferenceUnit: (row.unit_reference_unit as string | null) ?? null,
      })),
      currency: String(request.currency ?? shop.currency),
      customerMessage: (request.note as string | null) ?? null,
    };
  }

  async addToRequest(
    token: string | null,
    variantId: string,
    quantity: number,
  ): Promise<{ token: string; added: boolean }> {
    /**
     * The variant is read before anything is written, and read through the
     * store scope.
     *
     * A variant id arrives from a form, so it names whatever the sender chose.
     * Without this a visitor could add another store's product to their list —
     * and its title and price would render on this store's cart page.
     */
    const variant = await this.variantForRequest(variantId);
    if (!variant) return { token: isRequestToken(token) ? token : '', added: false };

    const existing = isRequestToken(token) ? await this.draftRow(token) : null;
    const settled = existing ? String(existing.handle) : randomToken();
    const requestId = existing ? String(existing.id) : `req_${randomToken()}`;

    if (!existing) {
      await this.query.table('requests').insert([
        {
          id: requestId,
          handle: settled,
          created_at: sqlNow(),
          updated_at: sqlNow(),
          version: 1,
          reference: referenceFor(settled),
          status: 'draft',
          currency: String((await this.shop()).currency),
          line_count: 0,
          published_channels: '[]',
        },
      ]);
    }

    /**
     * One line per variant: asking for two more of something you already asked
     * for is a quantity, not a second line. Themes rely on this — a cart that
     * grows a new row per click looks broken.
     */
    const line = await this.lineForVariant(requestId, variantId);
    if (line) {
      await this.setRequestLine(settled, String(line.id), Number(line.quantity ?? 0) + quantity);
      return { token: settled, added: true };
    }

    await this.query.table('request_lines').insert([
      {
        id: `rln_${randomToken()}`,
        handle: randomToken(),
        created_at: sqlNow(),
        updated_at: sqlNow(),
        version: 1,
        request_id: requestId,
        product_id: String(variant.product_id ?? ''),
        variant_id: variantId,
        title: titleFor(variant),
        sku: (variant.sku as string | null) ?? '',
        quantity,
        // The price as it is TODAY, frozen onto the line — a list a shopper
        // returns to next week shows what they were quoted.
        list_price_amount_minor: Number(variant.price_amount_minor ?? 0),
        list_price_currency: String(variant.price_currency ?? 'USD'),
        position: await this.nextPosition(requestId),
        published_channels: '[]',
      },
    ]);
    await this.recountRequest(requestId);
    return { token: settled, added: true };
  }

  async setRequestLine(token: string, lineId: string, quantity: number): Promise<void> {
    const request = isRequestToken(token) ? await this.draftRow(token) : null;
    if (!request) return;

    /**
     * Scoped to THIS request as well as to the store.
     *
     * A line id comes from a form. Without the request in the WHERE, one
     * visitor could set the quantity of a line in somebody else's cart — the
     * store scope alone does not stop that, because both carts belong to the
     * same store.
     */
    await this.query
      .table('request_lines')
      .where('request_id', String(request.id))
      .where('id', lineId)
      .update(
        quantity <= 0
          ? { deleted_at: sqlNow(), updated_at: sqlNow() }
          : { quantity, updated_at: sqlNow() },
      );

    await this.recountRequest(String(request.id));
  }

  async draftRequestRef(
    token: string,
  ): Promise<{ id: string; version: number; lineCount: number } | null> {
    const request = isRequestToken(token) ? await this.draftRow(token) : null;
    if (!request) return null;
    return {
      id: String(request.id),
      version: Number(request.version ?? 1),
      lineCount: Number(request.line_count ?? 0),
    };
  }

  async clearRequest(token: string): Promise<void> {
    const request = isRequestToken(token) ? await this.draftRow(token) : null;
    if (!request) return;

    await this.query
      .table('request_lines')
      .where('request_id', String(request.id))
      .whereNull('deleted_at')
      .update({ deleted_at: sqlNow(), updated_at: sqlNow() });

    await this.recountRequest(String(request.id));
  }

  /** The draft row for a token, or null if there is not one. */
  private async draftRow(token: string): Promise<Row | null> {
    return (
      (await this.query
        .table<Row>('requests')
        .where('handle', token)
        .where('status', 'draft')
        .whereNull('deleted_at')
        .first()) ?? null
    );
  }

  /** A variant, looked up inside this store so a forged id cannot cross stores. */
  private async variantForRequest(variantId: string): Promise<Row | null> {
    /**
     * The product's title comes back with the variant.
     *
     * A variant has no title of its own — only `option_values` — so a line
     * built from the variant row alone would be a nameless entry in the cart.
     */
    return (
      (await this.query
        .table<Row>('product_variants', { alias: 'v' })
        .select(
          star('v'),
          as(col('p.title'), 'product_title'),
          as(col('p.handle'), 'product_handle'),
        )
        .join('products', compare(col('p.id'), '=', col('v.product_id')), 'p')
        .where('v.id', variantId)
        .whereNull('v.deleted_at')
        .where('p.status', 'active')
        .whereNull('p.deleted_at')
        .first()) ?? null
    );
  }

  private async lineForVariant(requestId: string, variantId: string): Promise<Row | null> {
    return (
      (await this.query
        .table<Row>('request_lines')
        .where('request_id', requestId)
        .where('variant_id', variantId)
        .whereNull('deleted_at')
        .first()) ?? null
    );
  }

  private async nextPosition(requestId: string): Promise<number> {
    const rows = await this.query
      .table<Row>('request_lines')
      .select(as(add(coalesce(max(col('position')), 0), 1), 'n'))
      .where('request_id', requestId)
      .get();
    return Number(rows[0]?.n ?? 1);
  }

  /**
   * Keeps the stored counts honest after every change.
   *
   * Derived rather than incremented: an increment that runs twice, or not at
   * all, leaves a number nobody can explain and which a merchant sees in the
   * admin. Recomputing is one extra query on an action a shopper takes by hand.
   */
  private async recountRequest(requestId: string): Promise<void> {
    /**
     * The subqueries are filtered by the request id we already hold rather than
     * correlated to the row being updated.
     *
     * Same answer, and it avoids naming the outer table inside a subquery —
     * which the two engines disagree about, and which an UPDATE without a table
     * alias cannot express anyway.
     */
    const linesOfThisRequest = () =>
      this.query
        .table('request_lines', { alias: 'l' })
        .where('l.request_id', requestId)
        .whereNull('l.deleted_at');

    await this.query
      .table('requests')
      .where('id', requestId)
      .update({
        line_count: scalar(linesOfThisRequest().select(count())),
        subtotal_amount_minor: scalar(
          linesOfThisRequest().select(
            coalesce(sum(mul(col('l.quantity'), col('l.list_price_amount_minor'))), 0),
          ),
        ),
        updated_at: sqlNow(),
      });
  }

  /** One column's distinct values and how many products each would leave. */
  private async facetCounts(
    collection: CollectionRule,
    criteria: FilterCriteria,
    skip: FacetKind,
    column: string,
  ): Promise<{ value: string; count: number }[]> {
    const membership = this.membershipWhere(collection);
    if (!membership) return [];

    // A product with no vendor is not a vendor called "" — grouped on the
    // coalesced value and filtered out below, so the facet does not offer one.
    const value = coalesce(col(`p.${column}`), '');

    const query = this.query
      .table<Row>('products', { scope: 'none', alias: 'p' })
      .select(as(value, 'value'), as(count(), 'n'))
      .where('p.store_id', this.storeId())
      .where('p.status', 'active')
      .whereNull('p.deleted_at')
      .groupByExpression(value)
      .orderByAlias('value', 'ASC');

    for (const condition of [...membership, ...this.criteriaWhere(criteria, skip)]) {
      query.whereCondition(condition);
    }

    const rows = await query.get();
    return rows
      .map((row) => ({ value: String(row.value ?? ''), count: Number(row.n ?? 0) }))
      .filter((entry) => entry.value !== '');
  }

  /** The same, for tags, which live one join away. */
  private async tagCounts(
    collection: CollectionRule,
    criteria: FilterCriteria,
  ): Promise<{ value: string; count: number }[]> {
    const membership = this.membershipWhere(collection);
    if (!membership) return [];

    const query = this.query
      .table<Row>('products', { scope: 'none', alias: 'p' })
      .select(as(col('t.tag'), 'value'), as(countDistinct('p.id'), 'n'))
      .join('products_tags', compare(col('t.owner_id'), '=', col('p.id')), 't')
      .where('p.store_id', this.storeId())
      .where('p.status', 'active')
      .whereNull('p.deleted_at')
      .where('t.store_id', this.storeId())
      .groupBy('t.tag')
      .orderBy('t.tag', 'ASC');

    for (const condition of [...membership, ...this.criteriaWhere(criteria, 'tag')]) {
      query.whereCondition(condition);
    }

    const rows = await query.get();
    return rows.map((row) => ({ value: String(row.value ?? ''), count: Number(row.n ?? 0) }));
  }

  /** The cheapest and dearest product the other filters leave. */
  private async priceRange(
    collection: CollectionRule,
    criteria: FilterCriteria,
  ): Promise<{ min: number; max: number } | null> {
    const membership = this.membershipWhere(collection);
    if (!membership) return null;

    const price = coalesce(col('p.price_amount_minor'), 0);
    const query = this.query
      .table<Row>('products', { scope: 'none', alias: 'p' })
      .select(as(min(price), 'low'), as(max(price), 'high'))
      .where('p.store_id', this.storeId())
      .where('p.status', 'active')
      .whereNull('p.deleted_at');

    for (const condition of [...membership, ...this.criteriaWhere(criteria, 'price')]) {
      query.whereCondition(condition);
    }

    const rows = await query.get();
    const row = rows[0];
    if (!row || row.low === null || row.low === undefined) return null;
    return { min: Number(row.low), max: Number(row.high ?? row.low) };
  }

  /** The membership rule of one collection, read once and reused per request. */
  private async collectionRule(collectionId: string): Promise<CollectionRule | null> {
    /**
     * The automatic collection is every product, so it has no row to read and
     * no membership to apply — but it is still filtered and sorted like any
     * other. Handled here rather than short-circuited by its callers, which is
     * how it came to ignore filters entirely: `/collections/all?…tag=Sale`
     * returned the whole catalogue.
     */
    if (isAllProducts(collectionId)) {
      return {
        isAll: true, isManual: false, matchAny: false,
        productIds: [], conditions: [], exclusions: [],
      };
    }

    const row = await this.query
      .table<Row>('collections')
      .select('type', 'match', 'conditions', 'exclusions', 'product_ids')
      .where('id', collectionId)
      .whereNull('deleted_at')
      .first();

    if (!row) return null;

    return {
      isAll: false,
      isManual: String(row.type ?? 'manual') !== 'automated',
      matchAny: String(row.match ?? 'all') === 'any',
      productIds: parseIdList(row.product_ids),
      conditions: parseConditions(row.conditions),
      exclusions: parseConditions(row.exclusions),
    };
  }

  /**
   * The membership half of the WHERE, or null when the answer is "no products".
   *
   * Null rather than an empty array, because an empty array means "no
   * restriction" — and a membership predicate that is simply omitted returns
   * the entire catalogue under that collection's name, which is the worst
   * possible failure here.
   */
  private membershipWhere(collection: CollectionRule): SqlCondition[] | null {
    // No restriction at all, which is what "every product" means — and is
    // distinct from the null below, which means "no products".
    if (collection.isAll) return [];

    if (collection.isManual) {
      if (collection.productIds.length === 0) return null;
      return [inList(col('p.id'), [...collection.productIds])];
    }

    // An automated collection with no conditions selects nothing. The domain
    // forbids saving one, so this is a row that predates the rule or was
    // written around it — and the whole catalogue is not a safe reading.
    if (collection.conditions.length === 0) return null;

    const matched = collection.conditions.map((condition) => this.predicateFor(condition));
    const where: SqlCondition[] = [
      collection.matchAny ? or(...matched) : and(...matched),
    ];

    // Exclusions always win, and each acts alone regardless of the match mode —
    // "any" applies to inclusion, not to whether an exclusion counts.
    for (const exclusion of collection.exclusions) {
      where.push(not(this.predicateFor(exclusion)));
    }

    return where;
  }

  /**
   * The shopper's own narrowing, on top of whatever the collection holds.
   *
   * `skip` leaves one facet out, which is what makes the counts beside each
   * checkbox mean anything: "Blue (12)" has to be the number of products you
   * would see having ticked Blue, counted with every OTHER filter applied but
   * not with Blue itself — otherwise ticking one colour shows zero for all the
   * others and the filter looks broken.
   */
  private criteriaWhere(criteria: FilterCriteria, skip?: FacetKind): SqlCondition[] {
    const where: SqlCondition[] = [];

    /** A text column compared case-insensitively, with null read as empty. */
    const textIn = (column: string, values: readonly string[]): SqlCondition =>
      inList(
        lower(coalesce(col(column), '')),
        values.map((value) => lower(value)),
      );

    if (skip !== 'productType' && criteria.productTypes.length > 0) {
      where.push(textIn('p.product_type', criteria.productTypes));
    }

    if (skip !== 'vendor' && criteria.vendors.length > 0) {
      where.push(textIn('p.vendor', criteria.vendors));
    }

    if (skip !== 'tag' && criteria.tags.length > 0) {
      /**
       * Every tag, not any tag.
       *
       * Ticking two tags narrows; a shopper who wants both "waterproof" and
       * "lightweight" is not asking for everything that is either. One EXISTS
       * per tag is what expresses that.
       */
      for (const tag of criteria.tags) where.push(this.holdsTag(tag));
    }

    if (skip !== 'price') {
      // Inclusive, because a slider labelled "up to 50" that excludes 50 is a
      // slider a shopper will report as broken.
      const price = coalesce(col('p.price_amount_minor'), 0);
      if (criteria.priceMin !== null) where.push(compare(price, '>=', criteria.priceMin));
      if (criteria.priceMax !== null) where.push(compare(price, '<=', criteria.priceMax));
    }

    return where;
  }

  /**
   * Whether this product carries a tag — as a correlated subquery.
   *
   * Built through the adapter rather than as text so its values bind into the
   * OUTER statement's binder, in the order the finished SQL reads them. A
   * subquery with its own binder interleaves wrongly on a positional driver,
   * which is B19-002 one level down.
   */
  private holdsTag(tag: string): SqlCondition {
    return exists(
      this.query
        .table('products_tags', { scope: 'none', alias: 't' })
        .select(col('t.owner_id'))
        .whereCondition(compare(col('t.owner_id'), '=', col('p.id')))
        .where('t.store_id', this.storeId())
        .whereCondition(compare(lower(col('t.tag')), '=', lower(tag))),
    );
  }

  /**
   * A validated sort key as an ordering.
   *
   * The key is already narrowed to a known value by `parseSort` in the domain,
   * so nothing from the query string reaches here — and it is a lookup rather
   * than interpolation anyway, so that stays true if the caller ever changes.
   *
   * The id is always the last term. Two products with the same title or the
   * same price otherwise swap places between one page and the next, which
   * shows a shopper the same product twice and hides another entirely.
   */
  private orderBy(sort: string): readonly { value: string | Expression; direction: 'ASC' | 'DESC' }[] {
    const tail = { value: 'p.id', direction: 'DESC' as const };
    // A product with no price is not dearer than every product that has one.
    const price = coalesce(col('p.price_amount_minor'), 0);

    switch (sort) {
      case 'title-ascending':
        return [{ value: 'p.title', direction: 'ASC' }, tail];
      case 'title-descending':
        return [{ value: 'p.title', direction: 'DESC' }, tail];
      case 'price-ascending':
        return [{ value: price, direction: 'ASC' }, tail];
      case 'price-descending':
        return [{ value: price, direction: 'DESC' }, tail];
      case 'created-ascending':
        return [{ value: 'p.created_at', direction: 'ASC' }, tail];
      // Nothing records units sold yet, so "best selling" would be a made-up
      // order presented as a real one. Newest first until orders can answer it.
      case 'best-selling':
      case 'created-descending':
      default:
        return [{ value: 'p.created_at', direction: 'DESC' }, tail];
    }
  }

  /**
   * One condition, as an expression.
   *
   * Mirrors `matchesCondition` in the catalog domain field by field. Where that
   * function falls through to `false` — "price starts with", "title greater
   * than" — this produces a predicate that is never true, rather than throwing
   * or quietly dropping the condition. A dropped condition would widen the
   * collection, which is the direction that leaks products a merchant meant to
   * keep out.
   */
  private predicateFor(condition: Condition): SqlCondition {
    const { field, operator, value } = condition;

    // Tags are a set, so "contains" asks whether the set holds the tag — not
    // whether some concatenation of the tags contains the text.
    if (field === 'tag') {
      const holds = operator === 'equals' || operator === 'contains';
      const lacks = operator === 'notEquals' || operator === 'notContains';
      if (!holds && !lacks) return NEVER;
      return holds ? this.holdsTag(value) : not(this.holdsTag(value));
    }

    const numeric = NUMERIC_COLUMNS[field];
    if (numeric) {
      const expected = Number(value);
      // `Number('abc')` is NaN, which loses every comparison in JavaScript. SQL
      // would compare against NULL and lose them all too, but only by accident
      // — this says so.
      if (!Number.isFinite(expected)) return NEVER;

      const comparison = NUMERIC_OPERATORS[operator];
      if (!comparison) return NEVER;

      // A null compare-at price reads as zero, exactly as the domain's
      // `valueFor` does, so "compare-at price less than 100" includes the
      // products that have no compare-at price at all.
      return compare(coalesce(col(`p.${numeric}`), 0), comparison as never, expected);
    }

    const column = lower(coalesce(col(`p.${TEXT_COLUMNS[field]!}`), ''));
    const escaped = escapeLikeTerm(value.toLowerCase());

    switch (operator) {
      case 'equals':
        return compare(column, '=', lower(value));
      case 'notEquals':
        return compare(column, '<>', lower(value));
      case 'contains':
        return like(column, `%${escaped}%`);
      case 'notContains':
        return like(column, `%${escaped}%`, true);
      case 'startsWith':
        return like(column, `${escaped}%`);
      case 'endsWith':
        return like(column, `%${escaped}`);
      default:
        return NEVER;
    }
  }

  image(imageId: string): ImageRow | null {
    return this.query
      .table<Row>('product_images', { scope: 'none' })
      .where('store_id', this.storeId())
      .where('id', imageId)
      .first()
      .then((row) => (row ? toImage(row) : null)) as unknown as ImageRow | null;
  }

  async redirects(paths: readonly string[]): Promise<readonly RedirectRule[]> {
    const rows = await this.query
      .table<Row>('url_redirects')
      .select('path', 'target')
      .whereIn('path', paths)
      .whereNull('deleted_at')
      .orderBy('id', 'ASC')
      .get();
    return rows.map((row) => ({ from: String(row.path), to: String(row.target) }));
  }

  /**
   * What a merchant typed into the SEO panel for this record (**B40-007**).
   *
   * The satellite tables have existed since each entity declared
   * `toolkit: { seo: true }` — the platform provisions `<table>_seo` with the
   * columns core's `SeoFields` describes — and **the storefront had never read
   * one**. So §3.14's "editable where admin SEO UI claims" was false: a
   * merchant could tune a description in the admin, see the platform's own
   * preview of it, save it, and have the page keep rendering something else.
   *
   * Returns `EMPTY_SEO` rather than null for a record with no row, so a caller
   * cannot forget the case. Every field is nullable and the caller falls back
   * per field: a merchant who set a title and not a description must get their
   * title and the derived description, not one or the other wholesale.
   */
  async seoFor(table: SeoOwnerTable, ownerId: string): Promise<SeoFields> {
    /**
     * One branch per table, with the name written out.
     *
     * The obvious form is `.table(`${table}_seo`)`, and it was the first thing
     * written here. `tenant-scope-declared.test.mjs` failed it: that guard
     * compares the declared store-scoped list against every table this file
     * NAMES, and a name built by concatenation is invisible to it — and to
     * anyone grepping for `products_seo`. Four literals cost four lines and
     * keep both the guard and the reader able to find them.
     *
     * `sitemapEntries` above takes the same shape for the same reason, and says
     * so: clarity beats cleverness in a file where the alternative is a table
     * nobody can search for.
     */
    const row = await this.seoRow(table, ownerId);
    if (!row) return EMPTY_SEO;

    return {
      title: textOrNull(row.title),
      description: textOrNull(row.description),
      canonicalUrl: textOrNull(row.canonical_url),
      ogImageUrl: textOrNull(row.og_image_url),
      noIndex: Boolean(row.no_index),
      noFollow: Boolean(row.no_follow),
    };
  }

  /**
   * The satellite row, from the table that belongs to this entity.
   *
   * A switch with the names written out. See the note in `seoFor`: the shorter
   * `${table}_seo` is invisible to `tenant-scope-declared.test.mjs` and to
   * anyone grepping for `products_seo`.
   */
  private async seoRow(table: SeoOwnerTable, ownerId: string): Promise<Row | null> {
    const columns = ['title', 'description', 'canonical_url', 'og_image_url', 'no_index', 'no_follow'] as const;

    switch (table) {
      case 'products':
        return this.query.table<Row>('products_seo').select(...columns).where('owner_id', ownerId).first();
      case 'collections':
        return this.query.table<Row>('collections_seo').select(...columns).where('owner_id', ownerId).first();
      case 'pages':
        return this.query.table<Row>('pages_seo').select(...columns).where('owner_id', ownerId).first();
      case 'blog_posts':
        return this.query.table<Row>('blog_posts_seo').select(...columns).where('owner_id', ownerId).first();
      case 'blogs':
        return this.query.table<Row>('blogs_seo').select(...columns).where('owner_id', ownerId).first();
      case 'metaobject_entries':
        return this.query.table<Row>('metaobject_entries_seo').select(...columns).where('owner_id', ownerId).first();
      case 'metaobject_definitions':
        return this.query.table<Row>('metaobject_definitions_seo').select(...columns).where('owner_id', ownerId).first();
    }
  }

  async sitemapEntries(
    kind: string,
    page = 1,
    /** The host this store canonically answers on, when it has its own. */
    host?: string,
  ): Promise<readonly SitemapEntry[]> {
    const shop = await this.shop();
    const origin = `https://${host ?? shop.domain}`;
    const slice = sliceFor(page, shop.enabledLocales ?? []);

    /**
     * One query per kind rather than a union.
     *
     * The sitemap is fetched by crawlers a handful of times a day, so clarity
     * beats cleverness — and each kind has a different published condition,
     * which a union would have to carry in a CASE nobody could read.
     */
    switch (kind) {
      case 'product':
        /**
         * The shop's list as it stands, default FIRST — not re-parsed.
         *
         * `parseEnabledLocales` folds a default into a list, and passing `''`
         * for it put an empty locale at the head: the sitemap then emitted the
         * bare URL, `/en/products/…` AND `/fr-ca/products/…`, and the middle
         * one is the default language's own prefix, which **301s** (B52-005).
         * A sitemap listing a redirect is a sitemap teaching a crawler to
         * distrust it. `shop.enabledLocales` is already folded, ordered and
         * free of blanks — the language switcher reads the same list.
         */
        return this.productUrls(origin, shop.enabledLocales ?? [], slice);
      case 'collection':
        return this.collectionUrls(origin, shop.enabledLocales ?? [], slice);
      case 'page':
        return this.pageUrls(origin, shop.enabledLocales ?? [], slice);
      case 'index':
        return [{ loc: `${origin}/`, priority: 1.0, changefreq: 'daily' }];
      /**
       * **B40-002.** These two were advertised by the sitemap index and
       * answered by `default: return []`, so every published post on every
       * store was announced to crawlers and then listed nowhere. The demo
       * store had three of them.
       *
       * The condition matches what the storefront actually serves: a draft
       * post 404s, so listing one would be pointing a crawler at a 404.
       */
      case 'article':
        return this.articleUrls(origin, shop.enabledLocales ?? [], slice);
      case 'blog':
        return this.blogUrls(origin, shop.enabledLocales ?? [], slice);
      case 'entry':
        return this.entryUrls(origin, shop.enabledLocales ?? [], slice);
      case 'content-type':
        // A type has one address in every language.
        return localisedSitemapEntries(
          await this.sitemapRows('content-type', slice), new Map(), origin, '/pages/', shop.enabledLocales ?? [], 0.5,
        );
      default:
        return [];
    }
  }

  /**
   * How many files one kind needs, and when anything in it last changed.
   *
   * The same conditions as the lists, through the same builders: an index that
   * counted differently would advertise a file that is empty, or leave the
   * last records out of every file.
   */
  async sitemapSummary(kind: string): Promise<SitemapSummary> {
    if (kind === 'index') return { pages: 1, lastmod: null };
    const table = this.sitemapQuery(kind);
    if (!table) return { pages: 0, lastmod: null };

    const locales = (await this.shop()).enabledLocales ?? [];
    const { query, updated } = table;
    const row = await query.select(as(count(), 'total'), as(max(col(updated)), 'newest')).first();
    const total = Number(row?.total ?? 0);
    return {
      pages: Math.ceil(total / recordsPerSitemap(locales.length)),
      lastmod: (row?.newest as string | Date | null) ?? null,
    };
  }

  /**
   * What each kind lists, stated once for the files and for the index.
   *
   * A record its merchant hid from search engines is left out: listing it asks
   * a crawler to fetch a page whose own head tells it to go away.
   */
  private sitemapQuery(kind: string) {
    switch (kind) {
      case 'product':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('products', { alias: 'p' })
            .where('p.status', 'active')
            .whereNull('p.deleted_at')
            .whereCondition(this.listedInSearch('products')),
        };
      case 'collection':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('collections', { alias: 'p' })
            .whereNull('p.deleted_at')
            .whereCondition(this.listedInSearch('collections')),
        };
      case 'page':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('pages', { alias: 'p' })
            .where('p.status', 'published')
            .whereNull('p.deleted_at')
            .whereCondition(this.listedInSearch('pages')),
        };
      case 'blog':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('blogs', { alias: 'p' })
            .whereNull('p.deleted_at')
            .whereCondition(this.listedInSearch('blogs')),
        };
      case 'article':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('blog_posts', { alias: 'p' })
            .join('blogs', compare(col('b.id'), '=', col('p.blog_id')), 'b')
            .where('p.status', 'published')
            /**
             * `published` is not the same as LIVE. A scheduled post is
             * published with a future date and 404s until then; listing it
             * would announce an embargoed post early.
             */
            .whereCondition(LIVE_ARTICLE('p'))
            .whereNull('p.deleted_at')
            .whereNull('b.deleted_at')
            .whereCondition(this.listedInSearch('blog_posts')),
        };
      case 'entry':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('metaobject_entries', { alias: 'p' })
            .join(
              'metaobject_definitions',
              and(compare(col('d.store_id'), '=', col('p.store_id')), compare(col('d.id'), '=', col('p.definition_id'))),
              'd',
            )
            .whereCondition(LIVE_ENTRY('p'))
            .whereCondition(PAGES_OF_TYPE('d'))
            .whereCondition(this.listedInSearch('metaobject_entries')),
        };
      case 'content-type':
        return {
          updated: 'p.updated_at',
          query: this.query
            .table<Row>('metaobject_definitions', { alias: 'p' })
            .whereCondition(PAGES_OF_TYPE('p'))
            .whereCondition(this.listedInSearch('metaobject_definitions')),
        };
      default:
        return null;
    }
  }

  /** No satellite row saying otherwise. The names are literals — see `seoRow`. */
  private listedInSearch(owner: SeoOwnerTable): SqlCondition {
    const satellite = () => {
      switch (owner) {
        case 'products':
          return this.query.table('products_seo', { alias: 's' });
        case 'collections':
          return this.query.table('collections_seo', { alias: 's' });
        case 'pages':
          return this.query.table('pages_seo', { alias: 's' });
        case 'blogs':
          return this.query.table('blogs_seo', { alias: 's' });
        case 'blog_posts':
          return this.query.table('blog_posts_seo', { alias: 's' });
        case 'metaobject_entries':
          return this.query.table('metaobject_entries_seo', { alias: 's' });
        case 'metaobject_definitions':
          return this.query.table('metaobject_definitions_seo', { alias: 's' });
      }
    };
    return exists(
      satellite()
        .select(col('s.owner_id'))
        .whereCondition(compare(col('s.owner_id'), '=', col('p.id')))
        .where('s.no_index', true),
      true,
    );
  }

  /** One kind's rows for one file, in an order that does not move between files. */
  private async sitemapRows(kind: string, slice: SitemapSlice): Promise<readonly Row[]> {
    const source = this.sitemapQuery(kind);
    if (!source) return [];
    return source.query
      .select(
        col('p.id'),
        kind === 'content-type' ? as(col('p.address'), 'handle') : col('p.handle'),
        col('p.updated_at'),
        ...(kind === 'article' ? [col('p.blog_id'), as(col('b.handle'), 'blog_handle')] : []),
        ...(kind === 'entry' ? [as(col('d.address'), 'type_address'), as(col('d.translatable'), 'translatable')] : []),
      )
      /**
       * By id, not by date. Editing a post while a crawler is between file one
       * and file two would otherwise move a row across the boundary, and the
       * crawler would see one post twice and another not at all.
       */
      .orderBy('p.id', 'ASC')
      .limit(slice.limit)
      .offset(slice.offset)
      .get();
  }

  /**
   * Published posts, as the URLs a visitor actually reaches.
   *
   * A post lives at `/blogs/<blog>/<post>`, so this needs the blog's handle and
   * cannot go through `urlsFrom`'s flat prefix. Written as a join rather than a
   * post-query lookup per row: a store with two thousand posts would otherwise
   * make two thousand-and-one queries to build one sitemap a crawler reads
   * twice a day.
   */
  private async articleUrls(
    origin: string,
    locales: readonly string[],
    slice: SitemapSlice,
  ): Promise<readonly SitemapEntry[]> {
    const rows = await this.sitemapRows('article', slice);

    /**
     * BOTH segments now resolve per language (**B62-004**).
     *
     * Batch 62's rule — "the blog segment is always the source handle" — died
     * the moment `handle` joined `BLOG_TRANSLATABLE_FIELDS`. Each segment
     * falls back to its own source independently, so all four combinations are
     * addressable and every one of them is the address the router serves.
     */
    const translated = await this.translatedHandlesOf('blog_posts_translations', rows, locales);
    const blogHandles = await this.translatedHandlesOf(
      'blogs_translations',
      // The distinct blogs these posts belong to, as rows this reader accepts.
      [...new Map(rows.map((row) => [String(row.blog_id), { id: row.blog_id }])).values()],
      locales,
    );

    return localisedSitemapEntries(
      rows,
      translated,
      origin,
      (row, locale) => {
        const source = String(row.blog_handle);
        const byLocale = blogHandles.get(String(row.blog_id)) ?? {};
        return `/blogs/${byLocale[locale] ?? source}/`;
      },
      locales,
      0.6,
    );
  }

  /**
   * The blog index files, one `<url>` per published language (**B62-004**).
   *
   * The last of the five. A blog has no publication rule of its own — the
   * index of a blog with no live posts is still a page the theme renders — so
   * `deleted_at IS NULL` is the whole condition, as `urlsFrom` applied before.
   */
  private async blogUrls(
    origin: string,
    locales: readonly string[],
    slice: SitemapSlice,
  ): Promise<readonly SitemapEntry[]> {
    const rows = await this.sitemapRows('blog', slice);

    const translated = await this.translatedHandlesOf('blogs_translations', rows, locales);
    return localisedSitemapEntries(rows, translated, origin, '/blogs/', locales, 0.5);
  }

  /** Every live entry whose type has pages. */
  private async entryUrls(
    origin: string,
    locales: readonly string[],
    slice: SitemapSlice,
  ): Promise<readonly SitemapEntry[]> {
    const rows = await this.sitemapRows('entry', slice);
    const translated = await this.translatedHandlesOf(
      'metaobject_entries_translations',
      rows.filter((row) => onUnlessOff(row.translatable)),
      locales,
    );
    return localisedSitemapEntries(rows, translated, origin, (row) => `/pages/${String(row.type_address)}/`, locales, 0.6);
  }

  /**
   * Every product address a crawler should know about (**B58-006**).
   *
   * A translated handle is a second address, and the sitemap is the fifth
   * surface that has to agree about it — after the router, the redirect, the
   * canonical and the `hreflang` links Batch 58 landed. Until now this listed
   * source addresses only, so a merchant who translated their catalogue was
   * reachable in French and not discoverable: the alternates in each page's
   * head were the only hint a crawler had.
   *
   * **One URL per published language, and never one that 404s.** For a language
   * with a translated handle that is the translated address; for one without,
   * it is the source handle under that language's prefix, which the router
   * serves. The prefixed SOURCE address of a product that HAS a translation is
   * deliberately left out — it 301s onto the translated one, and listing both
   * is asking a crawler to discover a redirect.
   *
   * Each entry also carries `xhtml:link` alternates, which is what the protocol
   * asks for and what stops the French URL being read as a thin copy. The
   * domain has rendered them since it was written and nothing supplied any.
   */
  private async productUrls(
    origin: string,
    locales: readonly string[],
    slice: SitemapSlice,
  ): Promise<readonly SitemapEntry[]> {
    const rows = await this.sitemapRows('product', slice);

    /**
     * Every translated address in one query, not one per product.
     *
     * A catalogue of five thousand products would otherwise be five thousand
     * round trips to build a file a crawler reads twice a day.
     */
    const translated = await this.translatedHandlesOf('products_translations', rows, locales);
    return localisedSitemapEntries(rows, translated, origin, '/products/', locales, 0.8);
  }

  /**
   * The same file for collections (**B59-004**).
   *
   * Written as its own method rather than a parameter on `urlsFrom` for the
   * reason B54-004 gives about satellite tables: `tenant-scope-declared` reads
   * this file looking for the literal names, and a table name that arrives as
   * a string argument is invisible to it and to anyone grepping for
   * `collections_translations`. The arithmetic — which language gets which
   * address, and which addresses must never be listed — is shared, because
   * that is the part it would be dangerous to have two versions of.
   *
   * A collection has no `status`: it is visible because it exists, which is the
   * same rule `collectionCount` and `urlsFrom` already apply.
   */
  private async collectionUrls(
    origin: string,
    locales: readonly string[],
    slice: SitemapSlice,
  ): Promise<readonly SitemapEntry[]> {
    const rows = await this.sitemapRows('collection', slice);

    const translated = await this.translatedHandlesOf('collections_translations', rows, locales);
    return localisedSitemapEntries(rows, translated, origin, '/collections/', locales, 0.8);
  }

  /**
   * The same file for pages (**B59-004**).
   *
   * Its own method for the reason the collection's is: the table names have to
   * be literals in this file, because that is what `tenant-scope-declared`
   * reads and what anyone grepping for `pages_translations` expects
   * (**B54-004**, **B60-002**). What is shared is the arithmetic, which is the
   * part it would be dangerous to have two versions of.
   *
   * `status = 'published'` is the page's publication rule, exactly as the old
   * `urlsFrom` call carried it: a draft page 404s, so listing one would point
   * a crawler at a page the store deliberately does not serve.
   */
  private async pageUrls(
    origin: string,
    locales: readonly string[],
    slice: SitemapSlice,
  ): Promise<readonly SitemapEntry[]> {
    const rows = await this.sitemapRows('page', slice);

    const translated = await this.translatedHandlesOf('pages_translations', rows, locales);
    return localisedSitemapEntries(rows, translated, origin, '/pages/', locales, 0.5);
  }

  /**
   * Every published translated handle for these rows, in one query.
   *
   * The satellite is named by the caller as a literal and passed through as a
   * closed union, so the guard and a grep both still see it. Languages other
   * than the default only: the default language's address IS the source
   * handle, and asking for a translation of it would be asking a store to
   * translate English into English.
   */
  private async translatedHandlesOf(
    table:
      | 'products_translations'
      | 'collections_translations'
      | 'pages_translations'
      | 'blog_posts_translations'
      | 'blogs_translations'
      | 'metaobject_entries_translations',
    rows: readonly Row[],
    locales: readonly string[],
  ): Promise<Map<string, Record<string, string>>> {
    const byOwner = new Map<string, Record<string, string>>();
    const others = locales.slice(1);
    if (others.length === 0 || rows.length === 0) return byOwner;

    const ownerIds = rows.map((row) => String(row.id));
    const handles = await this.handlesFrom(table, ownerIds, others);

    for (const row of handles) {
      const value = String(row.value ?? '').trim();
      if (value === '') continue;
      const owner = String(row.owner_id);
      byOwner.set(owner, { ...(byOwner.get(owner) ?? {}), [String(row.locale)]: value });
    }

    return byOwner;
  }

  /**
   * The same read, per satellite, with each table name written out.
   *
   * Three near-identical queries rather than one with the name interpolated,
   * and that is deliberate: `tenant-scope-declared` reads this file for the
   * literal names, and a table that arrives as a string argument is invisible
   * to it and to anyone grepping for `pages_translations` (**B54-004**,
   * **B60-002**). The duplication is three lines of builder each; the thing it
   * buys is that the tenancy guard can still see what this file touches.
   */
  private async handlesFrom(
    table:
      | 'products_translations'
      | 'collections_translations'
      | 'pages_translations'
      | 'blog_posts_translations'
      | 'blogs_translations'
      | 'metaobject_entries_translations',
    ownerIds: readonly string[],
    locales: readonly string[],
  ): Promise<readonly Row[]> {
    switch (table) {
      case 'products_translations':
        return this.query
          .table<Row>('products_translations')
          .select('owner_id', 'locale', 'value')
          .whereIn('owner_id', [...ownerIds])
          .where('field', 'handle')
          .where('status', 'published')
          .whereIn('locale', [...locales])
          .get();
      case 'collections_translations':
        return this.query
          .table<Row>('collections_translations')
          .select('owner_id', 'locale', 'value')
          .whereIn('owner_id', [...ownerIds])
          .where('field', 'handle')
          .where('status', 'published')
          .whereIn('locale', [...locales])
          .get();
      case 'pages_translations':
        return this.query
          .table<Row>('pages_translations')
          .select('owner_id', 'locale', 'value')
          .whereIn('owner_id', [...ownerIds])
          .where('field', 'handle')
          .where('status', 'published')
          .whereIn('locale', [...locales])
          .get();
      case 'blog_posts_translations':
        return this.query
          .table<Row>('blog_posts_translations')
          .select('owner_id', 'locale', 'value')
          .whereIn('owner_id', [...ownerIds])
          .where('field', 'handle')
          .where('status', 'published')
          .whereIn('locale', [...locales])
          .get();
      case 'blogs_translations':
        return this.query
          .table<Row>('blogs_translations')
          .select('owner_id', 'locale', 'value')
          .whereIn('owner_id', [...ownerIds])
          .where('field', 'handle')
          .where('status', 'published')
          .whereIn('locale', [...locales])
          .get();
      case 'metaobject_entries_translations':
        return this.query
          .table<Row>('metaobject_entries_translations')
          .select('owner_id', 'locale', 'value')
          .whereIn('owner_id', [...ownerIds])
          .where('field', 'handle')
          .where('status', 'published')
          .whereIn('locale', [...locales])
          .get();
    }
  }
}

/**
 * One `<url>` per published language, for records that have an address per
 * language (**B59-001**, **B59-004**).
 *
 * Shared by products and collections because the interesting part is not the
 * table, it is the arithmetic — and specifically what must NOT be emitted. Two
 * URLs resolve and answer **301**, so listing either teaches a crawler to
 * discount the whole file:
 *
 *   · the default language under its own prefix (`/en/products/x`), which 301s
 *     onto the bare path because the default language has no prefix (B52-005);
 *   · the prefixed SOURCE handle of a record that HAS a translation
 *     (`/fr-ca/products/linen-shirt`), which 301s onto the translated address.
 *
 * A record nobody translated keeps its source handle under every prefix,
 * because that IS its address in those languages — withholding it would hide a
 * page that exists.
 */
function localisedSitemapEntries(
  rows: readonly Row[],
  translated: ReadonlyMap<string, Record<string, string>>,
  origin: string,
  /**
   * What comes before the handle — `/products/`, or a function of the row AND
   * the language.
   *
   * A function of the row because an article's address contains a second
   * handle that is not its own: `/blogs/{blog}/{post}`. A function of the
   * LANGUAGE too since Batch 63, because that second handle now translates as
   * well — a French post under a French blog is
   * `/fr-ca/blogs/nouvelles/prendre-soin-du-lin`, and the two segments resolve
   * independently (**B62-004**).
   */
  prefix: string | ((row: Row, locale: string) => string),
  locales: readonly string[],
  priority: number,
): readonly SitemapEntry[] {
  const defaultLocale = locales[0] ?? '';
  const entries: SitemapEntry[] = [];

  for (const row of rows) {
    const baseIn = (locale: string) =>
      typeof prefix === 'string' ? prefix : prefix(row, locale);
    const source = String(row.handle);
    const byLocale = translated.get(String(row.id)) ?? {};
    const addressIn = (locale: string) =>
      locale === defaultLocale
        ? `${origin}${baseIn(locale)}${source}`
        : `${origin}/${locale.toLowerCase()}${baseIn(locale)}${byLocale[locale] ?? source}`;

    /**
     * The alternates every entry carries, computed once per record: each
     * language's own address, plus `x-default` for a reader whose language the
     * store does not publish in — the same set the page's own head emits,
     * because two answers to "where is the French version" is the
     * duplicate-content problem in a different file.
     */
    const alternates =
      locales.length > 1
        ? [
            ...locales.map((locale) => ({ hreflang: locale, href: addressIn(locale) })),
            { hreflang: 'x-default', href: addressIn(defaultLocale) },
          ]
        : undefined;

    for (const locale of locales.length > 0 ? locales : [defaultLocale]) {
      entries.push({
        loc: addressIn(locale),
        lastmod: row.updated_at as string | null,
        priority,
        ...(alternates ? { alternates } : {}),
      });
    }
  }

  return entries;
}

/**
 * A `pages` row as the storefront reads it.
 *
 * Shared by the source lookup and the translated one (**B59-004**). Two copies
 * of a row mapping is how B58-002 happened — a hand-written list that named
 * columns the schema did not have — so the second reader uses the first's.
 */
/**
 * A `blogs` row as the storefront reads it, shared by both lookups.
 *
 * One mapping rather than two, for the reason `toPage` exists: a second copy
 * is how B58-002 named four columns the schema did not have.
 */
function toBlog(row: Row): BlogRow {
  return {
    id: String(row.id),
    handle: String(row.handle),
    title: String(row.title),
    commentPolicy: row.comment_policy as string | null,
    templateSuffix: textOrNull(row.template_suffix),
    updatedAt: row.updated_at as string | null,
  };
}

function toPage(row: Row): PageRow {
  return {
    id: String(row.id),
    handle: String(row.handle),
    title: String(row.title),
    body: row.body as string | null,
    templateSuffix: row.template_suffix as string | null,
    createdAt: row.created_at as string | null,
    publishedAt: row.published_at as string | null,
    updatedAt: row.updated_at as string | null,
  };
}

function toProduct(row: Row): ProductRow {
  return {
    unitQuantityValue: (row.unit_quantity_value as number | string | null) ?? null,
    unitQuantityUnit: (row.unit_quantity_unit as string | null) ?? null,
    unitReferenceValue: (row.unit_reference_value as number | string | null) ?? null,
    unitReferenceUnit: (row.unit_reference_unit as string | null) ?? null,
    id: String(row.id),
    handle: String(row.handle),
    title: String(row.title),
    description: row.description as string | null,
    status: row.status as string,
    vendor: row.vendor as string | null,
    productType: row.product_type as string | null,
    sku: row.sku as string | null,
    // `price_amount_minor` / `price_currency` is what the entity toolkit emits
    // for a money field. Reading `price_amount` returned undefined and every
    // price rendered as nothing, with no error anywhere.
    priceAmountMinor: row.price_amount_minor as string | null,
    compareAtPriceAmountMinor: row.compare_at_price_amount_minor as string | null,
    inventoryQuantity: row.inventory_quantity as number | null,
    optionNames: parseJson<string[]>(row.option_names) ?? [],
    createdAt: row.created_at as string | null,
    updatedAt: row.updated_at as string | null,
    publishedAt: row.published_at as string | null,
  };
}

/**
 * One blog post row, as the drops read it.
 *
 * Shared by the by-handle lookup, a blog's index and search, which mapped this
 * three separate ways — and search's copy omitted `blogId`, so the articles it
 * found could not build their own URLs.
 */
function toArticle(row: Row): ArticleRow {
  return {
    id: String(row.id),
    blogId: String(row.blog_id ?? ''),
    handle: String(row.handle),
    title: String(row.title),
    body: row.body as string | null,
    excerpt: row.excerpt as string | null,
    author: row.author as string | null,
    templateSuffix: textOrNull(row.template_suffix),
    image: textOrNull(row.image_url)
      ? {
          id: String(row.image_file_id ?? row.id),
          src: String(row.image_url),
          alt: row.image_alt as string | null,
          width: row.image_width as number | null,
          height: row.image_height as number | null,
        }
      : null,
    createdAt: row.created_at as string | null,
    publishedAt: row.published_at as string | null,
    updatedAt: row.updated_at as string | null,
  };
}

function toVariant(row: Row): VariantRow {
  return {
    unitQuantityValue: (row.unit_quantity_value as number | string | null) ?? null,
    unitQuantityUnit: (row.unit_quantity_unit as string | null) ?? null,
    unitReferenceValue: (row.unit_reference_value as number | string | null) ?? null,
    unitReferenceUnit: (row.unit_reference_unit as string | null) ?? null,
    id: String(row.id),
    productId: String(row.product_id),
    title: row.title as string | null,
    sku: row.sku as string | null,
    // `price_amount_minor` / `price_currency` is what the entity toolkit emits
    // for a money field. Reading `price_amount` returned undefined and every
    // price rendered as nothing, with no error anywhere.
    priceAmountMinor: row.price_amount_minor as string | null,
    compareAtPriceAmountMinor: row.compare_at_price_amount_minor as string | null,
    // Both shapes — see `parseStringList` (**B47-001**).
    optionValues: parseStringList(row.option_values),
    inventoryQuantity: row.inventory_quantity as number | null,
    barcode: row.barcode as string | null,
    imageId: row.image_id as string | null,
  };
}

function toImage(row: Row): ImageRow {
  return {
    id: String(row.id),
    src: String(row.src),
    width: row.width as number | null,
    height: row.height as number | null,
    alt: row.alt as string | null,
    position: row.position as number | null,
  };
}

/**
 * A collection's membership rule, as the catalog module writes it.
 *
 * Declared here rather than imported from `modules/catalog`, which a module may
 * only reach through its contracts. Widening those contracts to export the
 * matcher would not help: this needs the rule as SQL, not as a predicate over
 * products already in memory.
 */
interface Condition {
  readonly field: string;
  readonly operator: string;
  readonly value: string;
}

/** A collection's membership rule, parsed once from its row. */
interface CollectionRule {
  /** The automatic "all products" collection, which has no row and no rule. */
  readonly isAll: boolean;
  readonly isManual: boolean;
  readonly matchAny: boolean;
  readonly productIds: readonly string[];
  readonly conditions: readonly Condition[];
  readonly exclusions: readonly Condition[];
}

/** Which facet a query is counting, so it can leave that one out. */
type FacetKind = 'productType' | 'vendor' | 'tag' | 'price';

/** A predicate that is never true, for a condition the field cannot answer. */
/**
 * A predicate that matches nothing.
 *
 * What a nonsensical condition compiles to — "price starts with", "title
 * greater than" — rather than throwing or being dropped. Dropping it would
 * WIDEN the collection, which is the direction that leaks products a merchant
 * meant to keep out.
 */
const NEVER = never();

const TEXT_COLUMNS: Record<string, string | undefined> = {
  title: 'title',
  handle: 'handle',
  type: 'product_type',
  vendor: 'vendor',
};

/** The comparisons a number can answer. Anything else matches nothing. */
const NUMERIC_OPERATORS: Record<string, string | undefined> = {
  equals: '=',
  notEquals: '<>',
  greaterThan: '>',
  lessThan: '<',
};

const NUMERIC_COLUMNS: Record<string, string | undefined> = {
  price: 'price_amount_minor',
  compareAtPrice: 'compare_at_price_amount_minor',
  inventoryQuantity: 'inventory_quantity',
};

/**
 * Wildcards in a merchant's own condition value, made literal.
 *
 * A rule saying the title contains "50%" means those characters. Unescaped, the
 * `%` matches the rest of the title and the collection quietly swallows
 * products the merchant never chose.
 */
function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, (character) => `\\${character}`);
}

/**
 * Where each kind of record keeps its metafields.
 *
 * A closed table rather than `${ownerEntity}_metafields` built by hand: the
 * owner kind reaches this from a drop, and interpolating it into a table name
 * would make it a way to name any table in the database.
 */
const METAFIELD_TABLES: Record<string, string | undefined> = {
  Product: 'products_metafields',
  ProductVariant: 'product_variants_metafields',
  Collection: 'collections_metafields',
  Page: 'pages_metafields',
  Blog: 'blogs_metafields',
  Article: 'blog_posts_metafields',
  Store: 'stores_metafields',
};

/**
 * A stored metafield value, typed as its definition says.
 *
 * JSON types are parsed so a theme can walk them — the reference behaviour is
 * that `metafield.value` of a json type yields an object a template can index
 * into. Everything else stays the string it was stored as; guessing a number
 * out of a text field would change what a merchant typed.
 */
function metafieldValue(raw: unknown, valueType: string): unknown {
  if (raw === null || raw === undefined) return null;
  if (valueType === 'boolean') return raw === true || raw === 1 || String(raw) === 'true';
  // One too long to be exact as a number stays as it was written.
  if (valueType.startsWith('number_') && String(Number(raw)) === String(raw)) return Number(raw);
  if (!valueType.startsWith('json') && !valueType.startsWith('list.')) return String(raw);
  const parsed = parseJson<unknown>(raw);
  return parsed ?? String(raw);
}

function toPolicy(row: Row): PolicyRow {
  return {
    id: String(row.id),
    policyType: String(row.policy_type ?? ''),
    handle: String(row.handle),
    title: String(row.title),
    body: (row.body as string | null) ?? null,
  };
}

/** A JSON array column as strings, ignoring anything that is not one. */
function parseStringList(value: unknown): string[] {
  const parsed = parseJson<unknown>(value);
  if (Array.isArray(parsed)) {
    return parsed.map((entry) => String(entry ?? '').trim()).filter(Boolean);
  }

  /**
   * `option_values` is an OBJECT keyed by option name (**B47-001**).
   *
   * The catalog module has always stored it that way — `buildVariantMatrix`
   * produces `{ Size: 'Small', Colour: 'Ecru' }` and the repository
   * `JSON.stringify`s it — and this reader has always expected a positional
   * array, so it returned `[]` for every variant the platform itself created.
   * A merchant who added options in the admin got a product page with the
   * option NAMES and no values to pick: the picker rendered and could not be
   * used.
   *
   * It went unnoticed because the demo seed writes the array form by hand, so
   * the only products with working option values were the ones no code had
   * touched. Batch 47's variant import made it visible by creating the first
   * multi-option product through the real path.
   *
   * Both shapes are read rather than the rows being migrated: the array form is
   * in seeds and in any store seeded the same way, and a reader that accepts
   * what it is given is cheaper and safer than a data migration to make one
   * writer's opinion win. Insertion order is the option order — the same order
   * `optionNames` carries — because that is the order the matrix built them in.
   */
  if (parsed && typeof parsed === 'object') {
    return Object.values(parsed as Record<string, unknown>)
      .map((entry) => String(entry ?? '').trim())
      .filter(Boolean);
  }

  return [];
}

/** The ids of a manual collection, ignoring anything that is not one. */
function parseIdList(value: unknown): string[] {
  const parsed = parseJson<unknown[]>(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((entry): entry is string => typeof entry === 'string' && entry !== '');
}

/**
 * The conditions of an automated collection.
 *
 * A malformed entry is dropped rather than guessed at, and the caller treats
 * "no conditions" as "no products" — so a corrupt rule empties a collection
 * instead of publishing the whole catalogue under its name.
 */
function parseConditions(value: unknown): Condition[] {
  const parsed = parseJson<unknown[]>(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { field, operator, value: expected } = entry as Record<string, unknown>;
    if (typeof field !== 'string' || typeof operator !== 'string') return [];
    return [{ field, operator, value: String(expected ?? '') }];
  });
}

/**
 * What a cart line is called.
 *
 * The product's title, with the variant's own options after it when there is
 * more than the implicit single variant — "Linen Shirt · Medium". A variant
 * carries no title of its own, so building the line from the variant row alone
 * produces a nameless entry.
 */
function titleFor(variant: Row): string {
  const product = String(variant.product_title ?? '');
  // Both shapes — see `parseStringList` (**B47-001**). Before that, a line for a
  // variant the platform created read as the bare product title, so a cart with
  // a Small and a Medium in it showed the same name twice.
  const labels = parseStringList(variant.option_values);
  return labels.length > 0 ? `${product} · ${labels.join(' / ')}` : product;
}

/**
 * An unguessable name for a draft request.
 *
 * This is the value that ends up in a cookie and is the only thing standing
 * between one shopper's list and another's, so it comes from the platform's
 * random source rather than from a counter or a timestamp.
 */
function randomToken(): string {
  return randomUUID().replace(/-/g, '');
}

/**
 * What a merchant sees instead of the token.
 *
 * The token must never be shown: it is a session secret, and a merchant
 * reading it out of an admin screen could open somebody's cart. This is a
 * short, stable label derived from it for display only.
 */
function referenceFor(token: string): string {
  return `R-${token.slice(0, 8).toUpperCase()}`;
}

/** JSON columns arrive as a string on some drivers and parsed on others. */
function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
