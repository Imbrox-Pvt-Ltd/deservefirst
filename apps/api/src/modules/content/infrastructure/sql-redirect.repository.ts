/**
 * Content · infrastructure/sql-redirect.repository.ts
 * The redirects a handle change leaves behind.
 *
 * The storefront has read `url_redirects` since it was built, and nothing has
 * ever written a row. So renaming a page's handle silently broke every link to
 * it — every share, every menu entry, every search result — and the platform
 * already had the table, the reader, and `redirectForHandleChange` in core
 * describing exactly the row to insert.
 *
 * `created_by_system` marks these as the platform's rather than a merchant's,
 * so a redirects screen can later tell "we did this for you" from "you asked
 * for this" and let the second be deleted without losing the first.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Binder, writerFor } from '../../../core/database/bind';
import { requireStoreContext } from '../../../core/tenant-context';
import type { UrlRedirect } from '../../../core/entity-toolkit';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';

interface Row extends Record<string, unknown> {}

export class SqlRedirectRepository {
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
    return requireStoreContext('content.pages.redirects').storeId as string;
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
    const writer = writerFor(this.executor, 'recording a redirect');

    const retire = new Binder(this.dialect);
    const retireSql = `UPDATE ${this.q('url_redirects')}
        SET ${this.q('deleted_at')} = ${retire.add(redirect.createdAt)}
        WHERE ${this.q('store_id')} = ${retire.add(this.storeId())}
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
        WHERE ${this.q('store_id')} = ${repoint.add(this.storeId())}
          AND ${this.q('target')} = ${repoint.add(redirect.fromPath)}
          AND ${this.q('deleted_at')} IS NULL`;
    const repointed = repoint.finish(repointSql);
    await writer.execute(repointed.sql, repointed.parameters);

    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('url_redirects')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('path')}, ${this.q('target')}, ${this.q('created_by_system')})
      VALUES (${bind.add(randomUUID())}, ${bind.add(this.storeId())}, ${bind.add(null)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(redirect.fromPath)}, ${bind.add(redirect.toPath)}, 1)`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /** Live rules, newest first — for a screen and for the tests. */
  async list(): Promise<readonly { from: string; to: string; bySystem: boolean }[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('path')}, ${this.q('target')}, ${this.q('created_by_system')}
        FROM ${this.q('url_redirects')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => ({
      from: String(row.path),
      to: String(row.target),
      bySystem: row.created_by_system === 1 || row.created_by_system === true,
    }));
  }
}
