/**
 * Storefront · infrastructure/sql-redirects.ts
 * The redirect table: what the platform writes when a handle changes, and what
 * a merchant writes when they decide where an old link should lead.
 *
 * It lives with the storefront because the storefront owns the entity, the
 * table and the reader that applies the rules on every request. It started in
 * the content module — the first writer was a page rename — which put the only
 * writer of `url_redirects` outside the module that declares it, and would have
 * meant a second, competing writer here the moment a redirects screen existed.
 * Content still writes through it, through the port it declares, so nothing
 * about that direction changed.
 *
 * `created_by_system` marks the platform's rows from the merchant's, so the
 * screen can say "we did this for you" — and so deleting one is a different act
 * from deleting the other.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { requireStoreContext } from '../../core/tenant-context';
import type { UrlRedirect } from '../../core/entity-toolkit';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { Query, now } from '../../core/query';
import { normaliseRedirectPath, redirectPathSpellings } from '../domain/redirects';

interface Row extends Record<string, unknown> {}

/** One rule, as the admin reads it. */
export interface RedirectRecord {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly bySystem: boolean;
}

export class SqlUrlRedirects {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * `url_redirects` is declared store-scoped, so the tenant predicate is
     * injected — into the WHERE of every read and update, and into the VALUES
     * of the insert. This class used to write `store_id` into all six
     * statements by hand.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['url_redirects'],
    }),
  ) {}

  /**
   * The store from the ambient request context, exactly as every other
   * repository resolves it. Taking it at construction would let a service built
   * in one request write in another's boundary.
   */
  private storeId(): string {
    return requireStoreContext('storefront.redirects').storeId as string;
  }

  /**
   * The table, scoped to the ambient request's store.
   *
   * `forStore` is the other entry point — see `recordFor`, which runs where
   * there is no request to read a tenant from.
   */
  private redirects() {
    return this.query.table<Row>('url_redirects');
  }

  /**
   * Records a redirect, replacing any live rule for the same source.
   *
   * Renaming a page twice must not leave the first rule pointing at a handle
   * that no longer exists — a chain of stale hops is worse than the broken link
   * it was meant to fix. The old rule is soft-deleted rather than overwritten so
   * the history stays readable.
   */
  async record(redirect: UrlRedirect): Promise<void> {
    return this.recordFor(this.storeId(), redirect);
  }

  /**
   * The same write, for a caller that is not inside a request.
   *
   * A rename recorded from an event subscriber has no ambient store context —
   * the envelope carries the store instead — and `requireStoreContext` would
   * throw there. Without this the only thing that could leave a redirect behind
   * was a page edit, which is why renaming a PRODUCT still broke every link to
   * it while renaming a page did not.
   */
  async recordFor(storeId: string, redirect: UrlRedirect): Promise<void> {
    /**
     * `forStore` rather than the ambient context, and that is the whole reason
     * this method exists separately from `record`. The tenant still reaches the
     * WHERE and the INSERT VALUES the same way — it just comes from the
     * envelope instead of from a request nobody is in.
     */
    const scoped = this.query.forStore(storeId);
    const table = () => scoped.table<Row>('url_redirects');

    /**
     * Found first and changed by id: one address may be stored in either
     * spelling, and to some databases `/été` equals `/ete`.
     */
    const change = async (
      column: 'path' | 'target',
      address: string,
      values: Readonly<Record<string, string | Date>>,
    ): Promise<void> => {
      const rows = await table()
        .select('id', column)
        .whereIn(column, redirectPathSpellings(address))
        .whereNull('deleted_at')
        .get();
      const wanted = normaliseRedirectPath(address);
      const ids = rows
        .filter((row) => normaliseRedirectPath(String(row[column])) === wanted)
        .map((row) => String(row.id));
      if (ids.length > 0) await table().whereIn('id', ids).update(values);
    };

    await change('path', redirect.fromPath, { deleted_at: redirect.createdAt });

    /**
     * The new address is in use, so nothing may lead away from it.
     *
     * Rename `a` to `b` and back again and the first rule would still send `a`
     * to `b`, and repointing it below would send `a` to itself.
     */
    await change('path', redirect.toPath, { deleted_at: redirect.createdAt });

    /**
     * Anything that pointed AT the old path now points at the new one.
     *
     * Rename a page from `about` to `about-us` and then to `our-story`, and the
     * first rule would send `/pages/about` to a handle that no longer exists.
     * Repointing keeps one hop, which is what a search engine follows and what
     * a person pasting an old link needs.
     */
    await change('target', redirect.fromPath, {
      target: redirect.toPath,
      updated_at: redirect.createdAt,
    });

    await this.insertInto(table(), normaliseRedirectPath(redirect.fromPath), redirect.toPath, true);
  }

  /**
   * A rule a merchant asked for.
   *
   * Separate from `record` because the two differ in every way that matters:
   * this one is refused when the source is already taken rather than quietly
   * retiring what is there, and it does not repoint anything. A merchant typing
   * a rule over one they forgot about needs to be told, not obeyed.
   */
  /**
   * A rule somebody asked for.
   *
   * `bySystem` defaults to false because the merchant's own form is the common
   * caller — and it is a parameter at all because of **B58-007**: the
   * translated-handle rename goes through the same service and its rows listed
   * as "Added by you" on the redirects screen, beside the automatic ones the
   * import writes. The 301 fired either way; the label was the lie.
   */
  async create(from: string, to: string, bySystem = false): Promise<RedirectRecord> {
    const path = normaliseRedirectPath(from);
    const id = await this.insertInto(this.redirects(), path, to.trim(), bySystem);
    return { id, from: path, to: to.trim(), bySystem };
  }

  /**
   * The insert, given whichever scoped table the caller is working through.
   *
   * Taking the builder rather than a store id is what lets `record` and
   * `recordFor` share one insert while differing in where the tenant came from
   * — and neither of them names `store_id`, because the adapter puts it in.
   */
  private async insertInto(
    table: ReturnType<SqlUrlRedirects['redirects']>,
    path: string,
    target: string,
    bySystem: boolean,
  ): Promise<string> {
    const id = randomUUID();
    await table.insert([
      {
        id,
        handle: null,
        created_at: now(),
        updated_at: now(),
        version: 1,
        path,
        target,
        created_by_system: bySystem ? 1 : 0,
      },
    ]);
    return id;
  }

  /** The live rule for a path, or null. Used to refuse a duplicate source. */
  async findByPath(path: string): Promise<RedirectRecord | null> {
    const rows = await this.redirects()
      .select('id', 'path', 'target', 'created_by_system')
      .whereIn('path', redirectPathSpellings(path))
      .whereNull('deleted_at')
      .get();
    // Compared again here: to some databases `/été` and `/ete` are equal.
    const wanted = normaliseRedirectPath(path);
    const row = rows.find((found) => normaliseRedirectPath(String(found.path)) === wanted);
    return row ? this.toRecord(row) : null;
  }

  async findById(id: string): Promise<RedirectRecord | null> {
    const row = await this.redirects()
      .select('id', 'path', 'target', 'created_by_system')
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? this.toRecord(row) : null;
  }

  /**
   * Changes a rule in place.
   *
   * It becomes the merchant's: they have now decided where it leads, and the
   * list should stop saying the platform did.
   */
  async update(id: string, from: string, to: string): Promise<RedirectRecord | null> {
    const path = normaliseRedirectPath(from);
    const changed = await this.redirects()
      .where('id', id)
      .whereNull('deleted_at')
      .update({ path, target: to.trim(), created_by_system: 0, updated_at: now() });
    return changed > 0 ? { id, from: path, to: to.trim(), bySystem: false } : null;
  }

  /** Removes several. Returns how many were this store's to remove. */
  async removeMany(ids: readonly string[]): Promise<number> {
    if (ids.length === 0) return 0;
    return this.redirects()
      .whereIn('id', [...ids])
      .whereNull('deleted_at')
      .update({ deleted_at: now() });
  }

  /**
   * Removes a rule.
   *
   * Soft, like every delete on the platform: a merchant who removes the
   * redirect that was holding up their best-performing link needs it to be
   * recoverable, and the storefront reader already ignores deleted rows.
   *
   * Returns whether anything was removed, so the endpoint can 404 rather than
   * report success for an id in someone else's store.
   */
  async remove(id: string): Promise<boolean> {
    /**
     * The adapter reports how many rows it touched, so this is the answer
     * rather than a second query asking whether the first one worked. The row
     * being in another store is exactly the case that returns 0 — which is what
     * lets the endpoint 404 instead of reporting a success it did not have.
     */
    const removed = await this.redirects()
      .where('id', id)
      .whereNull('deleted_at')
      .update({ deleted_at: now() });
    return removed > 0;
  }

  private toRecord(row: Row): RedirectRecord {
    return {
      id: String(row.id),
      from: normaliseRedirectPath(String(row.path)),
      to: String(row.target),
      bySystem: row.created_by_system === 1 || row.created_by_system === true,
    };
  }

  /** Live rules, newest first — for the tests and for anything not paginating. */
  async list(): Promise<readonly RedirectRecord[]> {
    const rows = await this.redirects()
      .select('id', 'path', 'target', 'created_by_system')
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => this.toRecord(row));
  }
}

/**
 * What `recordFor` does, for many moves at once.
 *
 * The same three steps in the same order, in a few statements rather than four
 * for each move. Takes the query, already scoped to a store, so the caller can
 * keep its own progress in the same transaction. Doing it twice changes
 * nothing.
 */
export async function recordMoves(
  query: Query,
  moves: readonly { readonly from: string; readonly to: string }[],
): Promise<void> {
  if (moves.length === 0) return;
  const rules = () => query.table<Row>('url_redirects');
  const leadsTo = new Map(moves.map(({ from, to }) => [normaliseRedirectPath(from), to]));
  const found = async (column: 'path' | 'target', addresses: readonly string[]) =>
    rules()
      .select('id', column)
      .whereIn(column, [...new Set(addresses.flatMap((address) => redirectPathSpellings(address)))])
      .whereNull('deleted_at')
      .get();

  const inUse = new Set([...leadsTo.keys(), ...moves.map(({ to }) => normaliseRedirectPath(to))]);
  const retired = (await found('path', [...inUse])).filter((row) => inUse.has(normaliseRedirectPath(String(row.path))));
  if (retired.length > 0) await rules().whereIn('id', retired.map(({ id }) => String(id))).update({ deleted_at: now() });

  for (const row of await found('target', [...leadsTo.keys()])) {
    const target = leadsTo.get(normaliseRedirectPath(String(row.target)));
    if (target !== undefined) await rules().where('id', String(row.id)).update({ target, updated_at: now() });
  }

  await rules().insert(
    [...leadsTo].map(([path, target]) => ({
      id: randomUUID(), handle: null, created_at: now(), updated_at: now(), version: 1, path, target, created_by_system: true,
    })),
  );
}
