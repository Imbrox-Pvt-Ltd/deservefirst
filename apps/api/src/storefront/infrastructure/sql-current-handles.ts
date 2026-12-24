/**
 * Storefront · infrastructure/sql-current-handles.ts
 * What a record is called now, for a theme that names it by an older handle.
 *
 * Asked only after a lookup by the handle itself found nothing, and answers
 * with a handle, never a record: the caller reads that one through its own
 * rules, so a draft stays a draft. A handle that somebody holds today, even a
 * draft, means that record and nothing else.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { col, compare, as, Query } from '../../core/query';

type Row = Record<string, unknown>;

export type HandledKind = 'blog' | 'article' | 'page' | 'menu';

const TABLES = { blog: 'blogs', page: 'pages', menu: 'menus' } as const;

export class SqlCurrentHandles {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['blog_posts', 'blogs', 'earlier_handles', 'menus', 'pages'],
    });
  }

  /** The handle to read instead, or null when there is none. A post is `blog/post`. */
  async of(kind: HandledKind, handle: string): Promise<string | null> {
    return kind === 'article' ? this.ofPost(handle) : this.ofRecord(kind, handle);
  }

  /** Every menu's older handles, by menu. */
  async ofMenus(): Promise<ReadonlyMap<string, readonly string[]>> {
    const rows = await this.query
      .table<Row>('earlier_handles')
      .select('was', 'subject_id')
      .where('kind', 'menu')
      .get();
    const found = new Map<string, string[]>();
    for (const row of rows) {
      const menu = String(row.subject_id);
      found.set(menu, [...(found.get(menu) ?? []), String(row.was)]);
    }
    return found;
  }

  private async ofRecord(kind: keyof typeof TABLES, handle: string): Promise<string | null> {
    if (await this.holder(kind, handle)) return null;
    const id = await this.subject(kind, '', handle);
    if (!id) return null;
    const row = await this.query
      .table<Row>(TABLES[kind])
      .select('handle')
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? String(row.handle) : null;
  }

  private async ofPost(key: string): Promise<string | null> {
    const [blog, post] = key.split('/');
    if (!blog || !post) return null;
    const blogs = [await this.holder('blog', blog), await this.subject('blog', '', blog)];
    for (const blogId of blogs) {
      if (!blogId) continue;
      const inBlog = await this.query
        .table<Row>('blog_posts')
        .select('id')
        .where('blog_id', blogId)
        .where('handle', post)
        .whereNull('deleted_at')
        .first();
      const id = inBlog ? String(inBlog.id) : await this.subject('article', blogId, post);
      const now = id ? await this.addressOfPost(id) : null;
      if (now) return now === key ? null : now;
    }
    return null;
  }

  private async addressOfPost(id: string): Promise<string | null> {
    const row = await this.query
      .table<Row>('blog_posts', { alias: 'a' })
      .select(as(col('a.handle'), 'handle'), as(col('b.handle'), 'blog_handle'))
      .join('blogs', compare(col('b.id'), '=', col('a.blog_id')), 'b')
      .where('a.id', id)
      .whereNull('a.deleted_at')
      .whereNull('b.deleted_at')
      .first();
    return row ? `${String(row.blog_handle)}/${String(row.handle)}` : null;
  }

  private async holder(kind: keyof typeof TABLES, handle: string): Promise<string | null> {
    const row = await this.query
      .table<Row>(TABLES[kind])
      .select('id')
      .where('handle', handle)
      .whereNull('deleted_at')
      .first();
    return row ? String(row.id) : null;
  }

  private async subject(kind: HandledKind, scope: string, was: string): Promise<string | null> {
    const row = await this.query
      .table<Row>('earlier_handles')
      .select('subject_id')
      .where('kind', kind)
      .where('scope', scope)
      .where('was', was)
      .first();
    return row ? String(row.subject_id) : null;
  }
}
