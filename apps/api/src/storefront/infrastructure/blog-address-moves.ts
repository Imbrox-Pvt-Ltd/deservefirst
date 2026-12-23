/**
 * Storefront · infrastructure/blog-address-moves.ts
 * Keeps old post and blog addresses working after a rename or a move.
 *
 * Runs from an event, so there is no request to take a tenant from: every read
 * and write here is scoped to the store the envelope names.
 *
 * The content module announces the change and never learns that anybody keeps
 * redirects; the storefront owns the table and works out what moved.
 * Layer: infrastructure.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { Query } from '../../core/query';
import { postMoves, renameNotice, type AddressMove, type Named } from '../domain/blog-moves';
import { MAX_REDIRECT_PATH } from '../domain/redirects';
import type { SqlUrlRedirects } from './sql-redirects';

interface Row extends Record<string, unknown> {}

/** Enough posts per read to be quick, few enough to hold. */
const BATCH = 500;

export class BlogAddressMoves {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly redirects: SqlUrlRedirects,
    /** Every published language except the default, whose address has no prefix. */
    private readonly otherLocales: (storeId: string) => Promise<readonly string[]>,
  ) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['blogs', 'blog_posts', 'blogs_translations', 'blog_posts_translations'],
    });
  }

  /** A post was saved. Does nothing unless its address moved. */
  async postUpdated(storeId: string | null | undefined, payload: unknown): Promise<number> {
    const notice = renameNotice(payload);
    // On unless declined: a renamed post's links are worth keeping.
    if (!storeId || !notice?.blogId || notice.createRedirect === false) return 0;

    const after = await this.blog(storeId, notice.blogId);
    const before =
      notice.previousBlogId && notice.previousBlogId !== notice.blogId
        ? await this.blog(storeId, notice.previousBlogId)
        : after;
    // A blog deleted since has no handle to build the old address from.
    if (!after || !before) return 0;

    const post = await this.query
      .forStore(storeId)
      .table<Row>('blog_posts')
      .select('id')
      .where('blog_id', notice.blogId)
      .where('handle', notice.handle)
      .whereNull('deleted_at')
      .first();
    const translated = post
      ? ((await this.postHandles(storeId, [String(post.id)])).get(String(post.id)) ?? {})
      : {};

    return this.record(
      storeId,
      postMoves(
        { blog: before, post: { handle: notice.previousHandle, translated } },
        { blog: after, post: { handle: notice.handle, translated } },
        await this.otherLocales(storeId),
      ),
    );
  }

  /**
   * A blog was renamed: its own page moved, and every post beneath it.
   *
   * Every post that still exists, not only the live ones. A post unpublished
   * for the afternoon was live this morning, and its links are out there.
   */
  async blogUpdated(storeId: string | null | undefined, payload: unknown): Promise<number> {
    const notice = renameNotice(payload);
    if (!storeId || !notice || notice.previousHandle === notice.handle) return 0;
    // Off unless asked for, and each separately: this can be thousands of rules.
    const own = notice.createRedirect === true;
    if (!own && !notice.createPostRedirects) return 0;

    const row = await this.query
      .forStore(storeId)
      .table<Row>('blogs')
      .select('id')
      .where('handle', notice.handle)
      .whereNull('deleted_at')
      .first();
    const blog = row ? await this.blog(storeId, String(row.id)) : null;
    if (!row || !blog) return 0;

    const previous: Named = { handle: notice.previousHandle, translated: blog.translated };
    const locales = await this.otherLocales(storeId);
    let written = own
      ? await this.record(storeId, [
          { from: `/blogs/${previous.handle}`, to: `/blogs/${blog.handle}` },
        ])
      : 0;
    if (!notice.createPostRedirects) return written;

    for (let offset = 0; ; offset += BATCH) {
      const posts = await this.query
        .forStore(storeId)
        .table<Row>('blog_posts')
        .select('id', 'handle')
        .where('blog_id', String(row.id))
        .whereNull('deleted_at')
        .orderBy('id', 'ASC')
        .limit(BATCH)
        .offset(offset)
        .get();
      if (posts.length === 0) break;

      const handles = await this.postHandles(storeId, posts.map((post) => String(post.id)));
      for (const post of posts) {
        const named: Named = {
          handle: String(post.handle),
          translated: handles.get(String(post.id)) ?? {},
        };
        written += await this.record(
          storeId,
          postMoves({ blog: previous, post: named }, { blog, post: named }, locales),
        );
      }
      if (posts.length < BATCH) break;
    }
    return written;
  }

  private async record(storeId: string, all: readonly AddressMove[]): Promise<number> {
    // Two long handles can outgrow the column. Losing that one rule is better
    // than failing the merchant's rename over it.
    const moves = all.filter(
      (move) => move.from.length <= MAX_REDIRECT_PATH && move.to.length <= MAX_REDIRECT_PATH,
    );
    for (const move of moves) {
      await this.redirects.recordFor(storeId, {
        storeId: storeId as StoreId,
        fromPath: move.from,
        toPath: move.to,
        statusCode: 301,
        createdAt: new Date(),
      });
    }
    return moves.length;
  }

  private async blog(storeId: string, id: string): Promise<Named | null> {
    const scoped = this.query.forStore(storeId);
    const row = await scoped
      .table<Row>('blogs')
      .select('handle')
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    if (!row) return null;
    const rows = await scoped
      .table<Row>('blogs_translations')
      .select('locale', 'value')
      .where('owner_id', id)
      .where('field', 'handle')
      .where('status', 'published')
      .get();
    return { handle: String(row.handle), translated: byLocale(rows) };
  }

  private async postHandles(
    storeId: string,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, Readonly<Record<string, string>>>> {
    const rows = await this.query
      .forStore(storeId)
      .table<Row>('blog_posts_translations')
      .select('owner_id', 'locale', 'value')
      .whereIn('owner_id', [...ids])
      .where('field', 'handle')
      .where('status', 'published')
      .get();
    const grouped = new Map<string, Row[]>();
    for (const row of rows) {
      const owner = String(row.owner_id);
      grouped.set(owner, [...(grouped.get(owner) ?? []), row]);
    }
    return new Map([...grouped].map(([owner, owned]) => [owner, byLocale(owned)]));
  }
}

function byLocale(rows: readonly Row[]): Readonly<Record<string, string>> {
  return Object.fromEntries(
    rows
      .filter((row) => String(row.value ?? '').trim() !== '')
      .map((row) => [String(row.locale), String(row.value)]),
  );
}
