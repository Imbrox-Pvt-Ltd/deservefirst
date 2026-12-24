/**
 * Storefront · infrastructure/sql-store-resolver.ts
 * A hostname becomes a store, or nothing.
 *
 * This is the tenant boundary for every anonymous request the platform serves,
 * so the shape matters more than the code. The subdomain is **extracted and
 * then looked up** — never trusted as an identifier. A store id parsed out of a
 * header would be a tenant boundary made of string manipulation, and the only
 * thing standing between two merchants' data would be a regular expression.
 *
 * A host that is not ours resolves to nothing, and the transport answers 404
 * without saying which hosts do exist.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import type {
  ResolvedStore,
  StorefrontCheckout,
  StorefrontComments,
  StorefrontSubmissions,
  StoreResolver,
} from '../api/storefront-ports';


import type { ThemeSource } from '../domain';
import { FilesystemThemeSource } from './filesystem-theme-source';
import { Query, as, col, compare } from '../../core/query';
import type { FileUrl } from './sql-custom-data';
import { SqlStorefrontData } from './sql-storefront-data';

export interface StoreResolverOptions {
  /** The suffix storefronts live under, e.g. `stores.deservefirst.example`. */
  readonly storefrontHost: string;
  /** The public address of a library file, for a field that holds one. */
  readonly fileUrl?: FileUrl;
  /** Where filesystem-backed themes are rooted, in development. */
  readonly themeRoot: string;
  /**
   * Builds what carries out a form submission for one store.
   *
   * A factory rather than an instance: the quote service is store-scoped, and a
   * single one shared across every storefront request would serve whichever
   * store happened to construct it.
   */
  readonly submissionsFor?: (storeId: string, currency: string) => StorefrontSubmissions;
  readonly commentsFor?: (storeId: string) => StorefrontComments;
  /** Absent for a store on a plan that cannot take orders. */
  readonly checkoutFor?: (storeId: string, currency: string) => StorefrontCheckout;
  /**
   * Where a theme's files live, given its id and what it points at.
   *
   * Supplied rather than decided here, because the editor needs the same
   * answer — and when the two worked it out separately they disagreed the
   * moment versions arrived. Publishing wrote to
   * `.versions/{themeId}/{ref}` while this looked in `{root}/{ref}`, so a
   * successful publish returned a 500 to every visitor.
   */
  readonly themeSourceFor?: (
    theme: { id: string; versionRef: string },
  ) => ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
}

interface Row extends Record<string, unknown> {}

export class SqlStoreResolver implements StoreResolver {
  /**
   * Resolutions are cached briefly, keyed by host.
   *
   * A storefront resolves the store on every request, and that is one query
   * before any real work. The window is short because publishing a theme or
   * pausing a store must take effect quickly — a merchant who publishes and
   * sees no change assumes it failed and publishes again.
   */
  private readonly cache = new Map<string, { at: number; store: ResolvedStore | null }>();
  private static readonly TTL_MS = 5_000;
  /** Moves on every `forgetStore`, so an older lookup cannot write back. */
  private generation = 0;

  constructor(
    private readonly executor: QueryExecutor,
    private readonly options: StoreResolverOptions,
    private readonly now: () => number = () => Date.now(),
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * The Query Adapter. Built here from the executor this class already holds
     * when one is not supplied, because every statement in this file is
     * `scope: 'none'` by nature — resolving WHICH store a hostname belongs to
     * happens before a tenant exists.
     */
    private readonly query: Query = new Query(executor, dialect, { storeScopedTables: [] }),
  ) {}

  async resolve(host: string): Promise<ResolvedStore | null> {
    const cached = this.cache.get(host);
    if (cached && this.now() - cached.at < SqlStoreResolver.TTL_MS) return cached.store;

    /**
     * A lookup that began before `forgetStore` may hold the status it cleared,
     * and a store made private in between would be answered as open. Asked
     * again; a shop written to without pause gets the last answer, unkept.
     */
    for (let attempt = 0; ; attempt += 1) {
      const generation = this.generation;
      const store = await this.lookup(host);
      if (generation === this.generation) {
        this.cache.set(host, { at: this.now(), store });
        return store;
      }
      if (attempt === 2) return store;
    }
  }

  private async lookup(host: string): Promise<ResolvedStore | null> {
    /**
     * The platform's own subdomain first, then a connected domain.
     *
     * Order matters. The subdomain is derived from the handle and is
     * unforgeable — it cannot be claimed by a row — so checking it first means
     * no `store_domains` record can ever shadow the hostname a store is
     * guaranteed to answer on. `normaliseDomain` already refuses to store one,
     * and this is the second lock on the same door.
     */
    const handle = this.handleFor(host);
    const rows =
      handle !== null ? await this.storeByHandle(handle) : await this.storeByConnectedDomain(host);

    const row = rows[0];
    if (!row) return null;

    /**
     * A closed store is not served at all, and a paused one is suspended.
     *
     * Both differ from a private store, which answers with a password page and
     * is not decided here: see `accessFor` in the handler. `paused` used to
     * share that page, which told a visitor the shop was about to open.
     */
    const status = String(row.status ?? 'active');
    if (status === 'closed') return null;

    const storeId = String(row.id);
    const theme = await this.themeFor(storeId);
    if (!theme) return null;

    return {
      storeId,
      theme: theme.source,
      primaryHost: await this.primaryHostFor(storeId),
      themeVersion: theme.versionRef,
      suspended: status === 'paused',
      data: new SqlStorefrontData(this.executor, this.options.storefrontHost, this.dialect, undefined, this.options.fileUrl),
      /**
       * Absent when the platform cannot yet take submissions.
       *
       * The handler says so plainly rather than pretending a form worked, which
       * would lose a customer's enquiry silently.
       */
      checkout: this.options.checkoutFor?.(String(row.id), String(row.base_currency ?? 'USD')),
      comments: this.options.commentsFor?.(storeId),
      submissions: this.options.submissionsFor?.(
        storeId,
        String(row.base_currency ?? 'USD'),
      ),
    };
  }

  private async storeByHandle(handle: string): Promise<Row[]> {
    /**
     * `scope: 'none'`, and it is the honest word for what this is.
     *
     * "Which store answers on this hostname" is the question asked BEFORE a
     * tenant is known — there is nothing to scope it to, and the platform
     * context the storefront handler establishes around it is what makes it
     * legitimate. Saying so is better than a predicate that reads as tenancy
     * and is not.
     */
    const row = await this.query
      .table<Row>('stores', { scope: 'none' })
      .select('id', 'handle', 'type', 'status', 'base_currency')
      .where('handle', handle)
      .whereNull('deleted_at')
      .first();
    return row ? [row] : [];
  }

  /**
   * A hostname a merchant connected and PROVED they own.
   *
   * `status = 'verified'` is not a detail of this query, it is the whole point.
   * A row in `store_domains` records a claim; anyone may claim any hostname,
   * because DNS takes days to propagate and the claim has to exist before the
   * proof does. Dropping this condition would serve a store from any name
   * anybody typed into a form — including one they do not own.
   */
  private async storeByConnectedDomain(host: string): Promise<Row[]> {
    const row = await this.query
      .table<Row>('store_domains', { scope: 'none', alias: 'd' })
      .select(
        as(col('s.id'), 'id'),
        as(col('s.handle'), 'handle'),
        as(col('s.type'), 'type'),
        as(col('s.status'), 'status'),
        as(col('s.base_currency'), 'base_currency'),
      )
      .join('stores', compare(col('s.id'), '=', col('d.store_id')), 's')
      .where('d.host', host)
      // Not a detail of this query — the whole point. A row records a CLAIM,
      // and anyone may claim any hostname because DNS takes days and the claim
      // must exist before the proof does.
      .where('d.status', 'verified')
      .whereNull('d.deleted_at')
      .whereNull('s.deleted_at')
      .first();
    return row ? [row] : [];
  }

  /**
   * The hostname this store canonically lives at, if it has one.
   *
   * Read on resolution rather than per render, because the transport needs it
   * before it decides whether to redirect — and it is cached with the rest of
   * the resolution, so this costs one query per store per five seconds rather
   * than one per request.
   */
  private async primaryHostFor(storeId: string): Promise<string | null> {
    const row = await this.query
      .table<Row>('store_domains', { scope: 'none' })
      .select('host')
      .where('store_id', storeId)
      .where('role', 'primary')
      .where('status', 'verified')
      .whereNull('deleted_at')
      .first();
    return row ? String(row.host) : null;
  }

  /**
   * The store handle a hostname refers to, or null.
   *
   * The platform's own storefront suffix only. A hostname outside it is a
   * connected domain or nothing — see `storeByConnectedDomain`, where the
   * verification requirement lives.
   */
  private handleFor(host: string): string | null {
    const suffix = `.${this.options.storefrontHost}`;
    if (!host.endsWith(suffix)) return null;

    const handle = host.slice(0, -suffix.length);
    // One label. `a.b.stores.example` is not a store, and treating it as one
    // would make the boundary depend on how many dots an attacker used.
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(handle)) return null;
    return handle;
  }

  /**
   * The published theme for a store.
   *
   * Object-store themes are not implemented yet, so a store whose theme lives
   * there resolves to nothing rather than to a half-rendered page — an empty
   * storefront is a clearer failure than one missing every section.
   */
  /**
   * Why a host resolved to nothing.
   *
   * Deliberately a SECOND query on the 404 path rather than a richer return
   * from `resolve`: the hot path is a request that finds a store, and it should
   * not carry the cost of explaining a case it is not in.
   */
  async explain(host: string): Promise<'unknown' | 'no-theme'> {
    const normalised = host.trim().toLowerCase().replace(/:\d+$/, '');
    const handle = this.handleFor(normalised);
    const rows =
      handle !== null
        ? await this.storeByHandle(handle)
        : await this.storeByConnectedDomain(normalised);

    const row = rows[0];
    if (!row) return 'unknown';
    // A closed store is not "here but unfinished" — it is gone, as far as a
    // visitor is concerned, and saying otherwise would announce it still exists.
    if (String(row.status ?? 'active') === 'closed') return 'unknown';

    return (await this.themeFor(String(row.id))) ? 'unknown' : 'no-theme';
  }

  private async themeFor(storeId: string): Promise<{
    source: ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
    /** The version reference, which becomes part of every asset URL. */
    versionRef: string;
  } | null> {
    /**
     * Explicitly scoped by the id we just resolved, not by ambient context —
     * this runs while deciding WHICH store the request belongs to, so there is
     * no ambient tenant yet to inject.
     */
    const row = await this.query
      .table<Row>('themes', { scope: 'none' })
      .select('id', 'source_kind', 'source_ref')
      .where('store_id', storeId)
      .where('role', 'main')
      .whereNull('deleted_at')
      .first();

    if (!row) return null;
    if (String(row.source_kind) !== 'filesystem') return null;

    const reference = String(row.source_ref);
    // Merchant-adjacent data that becomes a path, so it is constrained before
    // anything reads it.
    if (!/^[A-Za-z0-9][\w.-]*$/.test(reference)) return null;

    /**
     * One place decides where a theme's files are.
     *
     * The composition root supplies this, and gives the editor the same
     * function — so a version written by a publish is read by the storefront
     * without either having to know the layout.
     */
    const source = this.options.themeSourceFor
      ? this.options.themeSourceFor({ id: String(row.id), versionRef: reference })
      : new FilesystemThemeSource(`${this.options.themeRoot}/${reference}`);

    return { source, versionRef: reference };
  }

  /**
   * Every hostname that found this store: its subdomain and each alias. And
   * every one that found nothing, since a domain just connected is one of those.
   */
  forgetStore(storeId: string): void {
    this.generation += 1;
    for (const [host, { store }] of this.cache) {
      if (store === null || store.storeId === storeId) this.cache.delete(host);
    }
  }

  forgetAll(): void {
    this.generation += 1;
    this.cache.clear();
  }

  /** Drops a cached resolution, for when a theme is published. */
  forget(host: string): void {
    this.cache.delete(host);
  }
}
