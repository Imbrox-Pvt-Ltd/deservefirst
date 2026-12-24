/**
 * Storefront · infrastructure/sql-editor-resources.ts
 * Finding the record a theme setting should point at.
 *
 * Reads the catalogue and content tables directly, the same way
 * `sql-storefront-data.ts` does and for the same reason: these are one store's
 * own records, and routing an editor's type-ahead through another module's
 * service layer would add a hop without adding a rule.
 *
 * One deliberate difference from the storefront's own queries, and it is the
 * point of the file. The storefront filters to PUBLISHED records because a
 * by-handle lookup for an anonymous visitor is a handle oracle. This does not:
 * it runs for a signed-in merchant looking at their own store, and a merchant
 * building a homepage before launch is referring to drafts on purpose. Hiding
 * them would make the picker useless exactly when it is most needed. What it
 * does instead is SAY which are unpublished, because a section pointing at an
 * invisible record renders empty and that is worth knowing before launch day
 * rather than after.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import {
  type Expression,
  Query,
  and,
  as,
  caseWhen,
  col,
  compare,
  isNotNull,
  like,
  now,
  or,
  valueOf,
} from '../../core/query';
import { requireStoreContext } from '../../core/tenant-context';
import { SqlCurrentHandles, type HandledKind } from './sql-current-handles';
import {
  normaliseSearchTerm,
  SEARCH_LIMIT,
  type ResourceMatch,
  type SearchableType,
} from '../domain';

type Row = Record<string, unknown>;

/**
 * How each searchable type maps to a table.
 *
 * A closed record keyed by the allow-list, so a type that is not one of them
 * cannot reach this — the type system refuses it here and `isSearchableType`
 * refuses it at the edge. A table name assembled from a query parameter is the
 * bug this shape exists to make unwritable.
 */
const SOURCES: Readonly<
  Record<
    SearchableType,
    {
      readonly table: string;
      /** How this kind decides whether customers can see it. */
      readonly publishedWhen: 'status' | 'published-at' | 'always';
      /**
       * The value of `status` that means public — because it is NOT the same
       * word for every kind, and assuming it was is B31-003.
       *
       * A page and an article are `published`. A product is `active`, and
       * nothing in the products table has ever held the string `published`. So
       * a single hard-coded comparison marked every product in the theme
       * editor's picker as unpublished, on a screen whose entire job is to say
       * which records a merchant can safely put on a page.
       */
      readonly publishedValue?: string;
      /** An extra column worth showing beside the title. */
      readonly context: string | null;
    }
  >
> = {
  product: {
    table: 'products',
    publishedWhen: 'status',
    // `active`, not `published` — see `publishedValue` above (B31-003).
    publishedValue: 'active',
    context: 'product_type',
  },
  collection: { table: 'collections', publishedWhen: 'always', context: null },
  page: { table: 'pages', publishedWhen: 'status', context: null },
  blog: { table: 'blogs', publishedWhen: 'always', context: null },
  article: { table: 'blog_posts', publishedWhen: 'status', context: 'author' },
  link_list: { table: 'menus', publishedWhen: 'always', context: null },
};

/** The kinds whose older handles are remembered. */
const KINDS: Partial<Record<SearchableType, HandledKind>> = {
  page: 'page',
  blog: 'blog',
  article: 'article',
  link_list: 'menu',
};

/** Every table `SOURCES` can name. All store-scoped, so all injected. */
const SCOPED_TABLES = [...new Set(Object.values(SOURCES).map((source) => source.table))];

export class SqlEditorResources {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * The Query Adapter. Every table `SOURCES` names is declared here, so the
     * tenant predicate is injected rather than written — which is what makes
     * `storeId` disappear from both statements below.
     *
     * The list is DERIVED from `SOURCES` rather than typed out beside it. A
     * second list would be a second thing to keep in step, and a table added to
     * `SOURCES` and forgotten here would read across every store on the
     * platform. That is B31-002, exactly.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: SCOPED_TABLES,
    }),
  ) {}

  /**
   * The records a list setting already names.
   *
   * Its own method rather than a search per handle: a featured-products row of
   * six would otherwise be six round trips to draw one field, and a merchant
   * opening a settings panel would watch it fill in.
   *
   * Returned in the order asked for, because a list setting's order is the
   * order it renders in — sorting by title here would silently rearrange the
   * merchant's row the next time they opened the panel. A handle that no longer
   * resolves is simply absent, and the caller is what notices.
   */
  async resolve(type: SearchableType, handles: readonly string[]): Promise<readonly ResourceMatch[]> {
    const found = await this.held(type, handles);
    const missing = handles.filter((handle) => !found.some((match) => match.handle === handle));
    if (missing.length === 0 || !(type in KINDS)) return found;

    // Named by an older handle. Answered under the handle asked for, which is
    // what the setting holds and what the storefront follows.
    const now = new Map<string, string>();
    for (const handle of missing) {
      const current = await new SqlCurrentHandles(this.executor, this.dialect).of(KINDS[type]!, handle);
      if (current) now.set(handle, current);
    }
    const renamed = await this.held(type, [...now.values()]);
    return handles.flatMap((handle) => {
      const same = found.find((entry) => entry.handle === handle);
      if (same) return [same];
      const match = renamed.find((entry) => entry.handle === now.get(handle));
      return match ? [{ ...match, handle, now: match.handle }] : [];
    });
  }

  private async held(type: SearchableType, handles: readonly string[]): Promise<readonly ResourceMatch[]> {
    if (handles.length === 0) return [];
    if (type === 'article') return this.resolveArticles(handles);

    // The tenant is injected, but a call with none in context is still a bug
    // in the caller and says so here rather than failing further down.
    requireStoreContext('storefront.editor.resources');
    const source = SOURCES[type];

    const rows = await this.query
      .table<Row>(source.table)
      .select(
        as(col('handle'), 'handle'),
        as(col('title'), 'title'),
        as(this.contextColumn(source), 'context'),
        as(this.publishedExpression(source), 'published'),
      )
      .whereNull('deleted_at')
      .whereIn('handle', handles)
      .get();

    const found = new Map(rows.map((row) => [String(row.handle), this.toMatch(row)]));
    return handles.map((handle) => found.get(handle)).filter((match): match is ResourceMatch => !!match);
  }

  /** The secondary line, or a bound empty string when the source has none. */
  private contextColumn(source: (typeof SOURCES)[SearchableType]): Expression {
    return source.context ? col(source.context) : valueOf('');
  }

  /**
   * Whether the record is public, as 1 or 0.
   *
   * `always` is a bound 1 rather than a literal, so this projection never puts
   * a value into the statement text — the property the adapter is for.
   */
  private publishedExpression(source: (typeof SOURCES)[SearchableType]): Expression {
    if (source.publishedWhen === 'status') {
      const live = source.publishedValue ?? 'published';
      return caseWhen([{ when: compare(col('status'), '=', live), then: 1 }], 0);
    }
    if (source.publishedWhen === 'published-at') {
      return caseWhen([{ when: isNotNull(col('published_at')), then: 1 }], 0);
    }
    return valueOf(1);
  }

  private toMatch(row: Row): ResourceMatch {
    return {
      handle: String(row.handle),
      title: String(row.title ?? row.handle),
      subtitle: row.context ? String(row.context) : null,
      // MySQL answers a CASE with 1/0 and Postgres with a boolean; both are
      // truthy-correct only after this, and `'0'` is a string that is not.
      published: row.published === 1 || row.published === true || row.published === '1',
    };
  }

  async search(type: SearchableType, term: string): Promise<readonly ResourceMatch[]> {
    requireStoreContext('storefront.editor.resources');
    const source = SOURCES[type];
    const search = normaliseSearchTerm(term);
    if (type === 'article') return this.searchArticles(search);

    /**
     * The bind ORDER used to be this method's whole problem, and it is now
     * nobody's. Building the filter above the statement read naturally and was
     * wrong: its values were bound before the store id, so on MySQL — where
     * each `?` takes the NEXT value — the store predicate was compared against
     * the merchant's search term. Conditions are values now and the adapter
     * compiles them in the order it emits them, so writing them in a different
     * order than they appear cannot arise.
     */
    const query = this.query
      .table<Row>(source.table)
      .select(
        as(col('handle'), 'handle'),
        as(col('title'), 'title'),
        as(this.contextColumn(source), 'context'),
        as(this.publishedExpression(source), 'published'),
      )
      .whereNull('deleted_at')
      .whereNotNull('handle')
      .orderBy('title', 'ASC')
      .limit(SEARCH_LIMIT);

    /**
     * Matched on title AND handle, because merchants search for both.
     *
     * Somebody who remembers "the linen one" types a word from the title;
     * somebody pasting from a URL has the handle. Matching only the title would
     * fail the second, which is the case the picker exists to fix.
     *
     * `normaliseSearchTerm` has already escaped the merchant's wildcards with a
     * backslash, which is the default escape on both engines — so the pattern
     * arrives finished and `like` takes it as it is.
     */
    if (search !== '') {
      const pattern = `%${search}%`;
      query.whereCondition(or(like(col('title'), pattern), like(col('handle'), pattern)));
    }

    const rows = await query.get();
    return rows.map((row) => this.toMatch(row));
  }

  /**
   * Posts, with the blog each belongs to.
   *
   * A post's handle is unique only inside its blog, so what a setting stores is
   * `news/first-post`. The post handle alone would not say which one.
   */
  private articles() {
    return this.query
      .table<Row>('blog_posts', { alias: 'a' })
      .join('blogs', compare(col('b.id'), '=', col('a.blog_id')), 'b')
      .select(
        as(col('a.handle'), 'handle'),
        as(col('a.title'), 'title'),
        as(col('b.handle'), 'blog_handle'),
        as(col('b.title'), 'context'),
        as(col('a.id'), 'id'),
        // A post with a date still to come is no more public than a draft.
        as(
          caseWhen(
            [
              {
                when: and(
                  compare(col('a.status'), '=', 'published'),
                  isNotNull(col('a.published_at')),
                  compare(col('a.published_at'), '<=', now()),
                ),
                then: 1,
              },
            ],
            0,
          ),
          'published',
        ),
      )
      .whereNull('a.deleted_at')
      .whereNull('b.deleted_at');
  }

  private toArticleMatch(row: Row): ResourceMatch {
    const match = this.toMatch(row);
    return { ...match, handle: `${String(row.blog_handle)}/${match.handle}` };
  }

  /**
   * One record to show a template with: the one named, or else one a visitor
   * could open, or else any there is.
   *
   * Its own read, because a search answers with the first twenty by title or
   * date, and a store may have more drafts than that before its first live one.
   */
  async sample(
    type: SearchableType,
    handle?: string,
  ): Promise<{ readonly id: string; readonly handle: string; readonly published: boolean } | null> {
    requireStoreContext('storefront.editor.resources');
    const source = SOURCES[type];
    const isArticle = type === 'article';
    const query = isArticle
      ? this.articles()
      : this.query
          .table<Row>(source.table)
          .select(
            as(col('id'), 'id'),
            as(col('handle'), 'handle'),
            as(col('title'), 'title'),
            as(this.publishedExpression(source), 'published'),
          )
          .whereNull('deleted_at')
          .whereNotNull('handle');
    const own = isArticle ? 'a.' : '';
    if (handle) query.where(`${own}handle`, handle.split('/').pop() as string);
    const rows = await query
      .orderByAlias('published', 'DESC')
      .orderBy(isArticle ? 'a.published_at' : 'title', isArticle ? 'DESC' : 'ASC')
      .limit(handle ? SEARCH_LIMIT : 1)
      .get();
    for (const row of rows) {
      const match = isArticle ? this.toArticleMatch(row) : this.toMatch(row);
      if (handle && match.handle !== handle) continue;
      return { id: String(row.id), handle: match.handle, published: match.published };
    }
    return null;
  }

  private async searchArticles(search: string): Promise<readonly ResourceMatch[]> {
    const query = this.articles().orderBy('a.published_at', 'DESC').limit(SEARCH_LIMIT);
    if (search !== '') {
      const pattern = `%${search}%`;
      query.whereCondition(or(like(col('a.title'), pattern), like(col('a.handle'), pattern)));
    }
    return (await query.get()).map((row) => this.toArticleMatch(row));
  }

  private async resolveArticles(handles: readonly string[]): Promise<readonly ResourceMatch[]> {
    const posts = handles.map((handle) => handle.split('/').pop() as string);
    const rows = await this.articles().whereIn('a.handle', posts).get();
    const found = new Map(rows.map((row) => [this.toArticleMatch(row).handle, this.toArticleMatch(row)]));
    return handles.map((handle) => found.get(handle)).filter((match): match is ResourceMatch => !!match);
  }
}
