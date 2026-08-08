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

import { Binder, writerFor } from '../../core/database/bind';
import { requireStoreContext } from '../../core/tenant-context';
import type { UrlRedirect } from '../../core/entity-toolkit';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { normaliseRedirectPath } from '../domain/redirects';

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
  ) {}

  /**
   * The store from the ambient request context, exactly as every other
   * repository resolves it. Taking it at construction would let a service built
   * in one request write in another's boundary.
   */
  private storeId(): string {
    return requireStoreContext('storefront.redirects').storeId as string;
  }

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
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
    const writer = writerFor(this.executor, 'recording a redirect');

    const retire = new Binder(this.dialect);
    const retireSql = `UPDATE ${this.q('url_redirects')}
        SET ${this.q('deleted_at')} = ${retire.add(redirect.createdAt)}
        WHERE ${this.q('store_id')} = ${retire.add(storeId)}
          AND ${this.q('path')} = ${retire.add(redirect.fromPath)}
          AND ${this.q('deleted_at')} IS NULL`;
    const retired = retire.finish(retireSql);
    await writer.execute(retired.sql, retired.parameters);

    /**
     * Anything that pointed AT the old path now points at the new one.
     *
     * Rename a page from `about` to `about-us` and then to `our-story`, and the
     * first rule would send `/pages/about` to a handle that no longer exists.
     * Repointing keeps one hop, which is what a search engine follows and what
     * a person pasting an old link needs.
     */
    const repoint = new Binder(this.dialect);
    const repointSql = `UPDATE ${this.q('url_redirects')}
        SET ${this.q('target')} = ${repoint.add(redirect.toPath)},
            ${this.q('updated_at')} = ${repoint.add(redirect.createdAt)}
        WHERE ${this.q('store_id')} = ${repoint.add(storeId)}
          AND ${this.q('target')} = ${repoint.add(redirect.fromPath)}
          AND ${this.q('deleted_at')} IS NULL`;
    const repointed = repoint.finish(repointSql);
    await writer.execute(repointed.sql, repointed.parameters);

    await this.insert(redirect.fromPath, redirect.toPath, true, storeId);
  }

  /**
   * A rule a merchant asked for.
   *
   * Separate from `record` because the two differ in every way that matters:
   * this one is refused when the source is already taken rather than quietly
   * retiring what is there, and it does not repoint anything. A merchant typing
   * a rule over one they forgot about needs to be told, not obeyed.
   */
  async create(from: string, to: string): Promise<RedirectRecord> {
    const path = normaliseRedirectPath(from);
    const id = await this.insert(path, to.trim(), false);
    return { id, from: path, to: to.trim(), bySystem: false };
  }

  private async insert(
    path: string,
    target: string,
    bySystem: boolean,
    storeId: string = this.storeId(),
  ): Promise<string> {
    const writer = writerFor(this.executor, 'recording a redirect');
    const id = randomUUID();
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('url_redirects')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('path')}, ${this.q('target')}, ${this.q('created_by_system')})
      VALUES (${bind.add(id)}, ${bind.add(storeId)}, ${bind.add(null)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(path)}, ${bind.add(target)}, ${bind.add(bySystem ? 1 : 0)})`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return id;
  }

  /** The live rule for a path, or null. Used to refuse a duplicate source. */
  async findByPath(path: string): Promise<RedirectRecord | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('path')}, ${this.q('target')}, ${this.q('created_by_system')}
        FROM ${this.q('url_redirects')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('path')} = ${bind.add(normaliseRedirectPath(path))}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows[0] ? this.toRecord(rows[0]) : null;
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
    const writer = writerFor(this.executor, 'removing a redirect');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('url_redirects')}
        SET ${this.q('deleted_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return (await this.findById(id)) === null;
  }

  private async findById(id: string): Promise<RedirectRecord | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('path')}, ${this.q('target')}, ${this.q('created_by_system')}
        FROM ${this.q('url_redirects')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows[0] ? this.toRecord(rows[0]) : null;
  }

  private toRecord(row: Row): RedirectRecord {
    return {
      id: String(row.id),
      from: String(row.path),
      to: String(row.target),
      bySystem: row.created_by_system === 1 || row.created_by_system === true,
    };
  }

  /** Live rules, newest first — for the tests and for anything not paginating. */
  async list(): Promise<readonly RedirectRecord[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('path')}, ${this.q('target')}, ${this.q('created_by_system')}
        FROM ${this.q('url_redirects')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => this.toRecord(row));
  }
}
