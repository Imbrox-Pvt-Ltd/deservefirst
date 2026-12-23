/**
 * Content · infrastructure/index.ts
 * Persistence for pages, metaobject definitions and their entries. Every query
 * here is store-scoped — the fitness suite fails the build on any that is not
 * (§14.2).
 *
 * Entry values are a JSON column rather than an entity-attribute-value table.
 * That is what makes a merchant inventing a content type a row rather than a
 * migration (§17.4): the shape lives in the definition, so the storage does not
 * need to know it.
 * Layer: infrastructure.
 */

import { type Connection, type ListQuery, type ResourceDefinition } from '@deservefirst/contracts';

import { SqlAggregateRepository, parseJsonArray, parseJsonColumn } from '../../../core/database';
import { Query, now } from '../../../core/query';
import { randomUUID } from 'node:crypto';
import type { PageRevision } from '../application';
import { requireStoreContext } from '../../../core/tenant-context';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import {
  blogPostResource,
  policyResource,
  blogResource,
  menuResource,
  metaobjectDefinitionResource,
  metaobjectEntryResource,
  pageResource,
} from '../contracts';
import type {
  Blog,
  BlogPost,
  Policy,
  PolicyKind,
  Menu,
  MetaobjectDefinition,
  MetaobjectEntry,
  MetaobjectFieldDefinition,
  Page,
} from '../domain';
import type { DefinitionRepository, EntryRepository, PageRepository } from '../application';

// --- pages -------------------------------------------------------------------

interface PageRow extends Record<string, unknown> {
  id: string;
  handle: string;
  title: string;
  body: string | null;
  status: string;
  template_suffix: string | null;
  published_at: Date | string | null;
  scheduled_at: Date | string | null;
  version: number;
}

export class SqlPageRepository
  extends SqlAggregateRepository<Page, PageRow>
  implements PageRepository
{
  protected readonly tableName = 'pages';
  protected readonly resource: ResourceDefinition = pageResource;
  protected readonly operation = 'content.pages';

  protected toDomain(row: PageRow): Page {
    return {
      id: row.id,
      handle: row.handle,
      title: row.title,
      body: row.body ?? '',
      status: row.status as Page['status'],
      templateSuffix: row.template_suffix,
      publishedAt: row.published_at ? new Date(row.published_at as string) : null,
      scheduledAt: row.scheduled_at ? new Date(row.scheduled_at as string) : null,
      version: Number(row.version),
    };
  }

  protected toColumns(entity: Page): Record<string, unknown> {
    return {
      handle: entity.handle,
      title: entity.title,
      body: entity.body,
      status: entity.status,
      template_suffix: entity.templateSuffix,
      published_at: entity.publishedAt,
      scheduled_at: entity.scheduledAt,
    };
  }

  /**
   * Drafts whose moment has arrived.
   *
   * Store-scoped like every other read here, which is what makes the scheduler
   * run per store rather than across the platform: the job asks each tenant
   * this question inside that tenant's context, and the guard refuses it
   * otherwise.
   *
   * Bounded, because a scheduler must not read an unbounded set into memory if
   * a store schedules a thousand pages for one minute — the rest arrive on the
   * next tick, a minute later.
   */
  async dueForPublish(at: Date, limit = 100): Promise<readonly Page[]> {
    requireStoreContext('content.pages.due');
    const rows = await this.adapter
      .table<PageRow>('pages')
      .whereNull('deleted_at')
      .where('status', 'draft')
      // A page with no date is not scheduled; `<= at` alone would let one
      // through the moment the column defaulted to null on some engine.
      .whereNotNull('scheduled_at')
      .where('scheduled_at', '<=', at)
      .orderBy('scheduled_at', 'ASC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toDomain(row));
  }
}

/**
 * A page's edit history, as the toolkit recorded it.
 *
 * NOT revisions. The timeline records that a page was edited and which fields
 * moved; it does not keep the body as it was, so there is nothing to restore
 * to. That distinction is the whole reason this is called history on the screen
 * — a list that looks like versions and cannot restore one is worse than no
 * list at all.
 */
export class SqlPageHistoryRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['pages_timeline'],
    }),
  ) {}

  async forPage(
    pageId: string,
    limit = 25,
  ): Promise<readonly { id: string; message: string; at: string; changes: readonly { field: string }[] }[]> {
    requireStoreContext('content.pages.history');
    const rows = await this.query
      .table('pages_timeline')
      .select('id', 'message', 'changes', 'created_at')
      .where('owner_id', pageId)
      .orderBy('created_at', 'DESC')
      .limit(limit)
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      message: String(row.message ?? ''),
      at: new Date(String(row.created_at)).toISOString(),
      changes: parseJsonArray<{ field: string }>(row.changes),
    }));
  }
}

/**
 * Saved versions of a page's content.
 *
 * Append-only by design: nothing updates or deletes a row here, because a
 * history that can be edited is not a history. Restoring writes a NEW row
 * rather than removing the ones after it.
 */
export class SqlPageRevisionRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => randomUUID(),
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['page_revisions'],
    }),
  ) {}

  private revisions() {
    requireStoreContext('content.pages.revisions');
    return this.query.table('page_revisions');
  }

  private row(row: Record<string, unknown>): PageRevision {
    return {
      id: String(row.id),
      pageId: String(row.page_id),
      pageVersion: Number(row.page_version),
      title: String(row.title ?? ''),
      body: row.body === null || row.body === undefined ? '' : String(row.body),
      authorName: row.author_name === null || row.author_name === undefined ? null : String(row.author_name),
      reason: row.reason === 'restored' ? 'restored' : 'saved',
      restoredFromVersion:
        row.restored_from_version === null || row.restored_from_version === undefined
          ? null
          : Number(row.restored_from_version),
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  async append(revision: Omit<PageRevision, 'id' | 'createdAt'>): Promise<void> {
    await this.revisions().insert([
      {
        id: this.newId(),
        page_id: revision.pageId,
        page_version: revision.pageVersion,
        title: revision.title,
        body: revision.body,
        author_name: revision.authorName,
        reason: revision.reason,
        restored_from_version: revision.restoredFromVersion,
      },
    ]);
  }

  async list(pageId: string, limit = 25): Promise<readonly PageRevision[]> {
    const rows = await this.revisions()
      .where('page_id', pageId)
      .whereNull('deleted_at')
      .orderBy('page_version', 'DESC')
      .limit(limit)
      .get();
    return rows.map((row: Record<string, unknown>) => this.row(row));
  }

  async find(pageId: string, revisionId: string): Promise<PageRevision | null> {
    /**
     * Scoped by page as well as id. A revision id alone would let one page's
     * editor restore another page's body by guessing — the store predicate
     * stops it crossing tenants, and this stops it crossing pages.
     */
    const rows = [
      await this.revisions()
        .where('page_id', pageId)
        .where('id', revisionId)
        .whereNull('deleted_at')
        .first(),
    ].filter((row): row is Record<string, unknown> => row !== null);
    return rows[0] ? this.row(rows[0]) : null;
  }
}

// --- policies ------------------------------------------------------------------

interface PolicyRow extends Record<string, unknown> {
  id: string;
  policy_type: string;
  title: string;
  handle: string;
  body: string | null;
  version: number;
}

/**
 * The store's legal pages.
 *
 * The table, the resource and the storefront's reader have existed since the
 * content module was written; nothing ever wrote a row, so `shop.refund_policy`
 * was empty in every theme and the footer link never appeared.
 */
export class SqlPolicyRepository extends SqlAggregateRepository<Policy, PolicyRow> {
  protected readonly tableName = 'policies';
  protected readonly resource: ResourceDefinition = policyResource;
  protected readonly operation = 'content.policies';

  protected toDomain(row: PolicyRow): Policy {
    return {
      id: row.id,
      policyType: row.policy_type as PolicyKind,
      title: row.title,
      handle: row.handle,
      body: row.body ?? '',
      version: Number(row.version),
    };
  }

  protected toColumns(entity: Policy): Record<string, unknown> {
    return {
      handle: entity.handle,
      policy_type: entity.policyType,
      title: entity.title,
      body: entity.body,
    };
  }

  /** Every written policy, keyed by kind by the caller. */
  async all(): Promise<readonly Policy[]> {
    const rows = await this.adapter
      .table<PolicyRow>(this.tableName)
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async findByKind(kind: PolicyKind): Promise<Policy | null> {
    const row = await this.adapter
      .table<PolicyRow>(this.tableName)
      .where('policy_type', kind)
      .whereNull('deleted_at')
      .first();
    return row ? this.toDomain(row) : null;
  }
}

// --- menus and blog posts -----------------------------------------------------

interface MenuRow extends Record<string, unknown> {
  id: string;
  handle: string;
  title: string;
  items: unknown;
  version: number;
}

/** JSON columns come back parsed on one driver and as text on another. */
function parsedJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export class SqlMenuRepository extends SqlAggregateRepository<Menu, MenuRow> {
  protected readonly tableName = 'menus';
  protected readonly resource: ResourceDefinition = menuResource;
  protected readonly operation = 'content.menus';

  protected toDomain(row: MenuRow): Menu {
    return {
      id: row.id,
      handle: row.handle,
      title: row.title,
      // The whole tree in one column: a menu is always read and written whole,
      // so a table of rows with parent pointers buys nothing and costs the
      // ordering a tree needs.
      items: parsedJson<Menu['items']>(row.items, []),
      version: Number(row.version),
    };
  }

  protected toColumns(entity: Menu): Record<string, unknown> {
    return {
      handle: entity.handle,
      title: entity.title,
      items: JSON.stringify(entity.items),
    };
  }

  /**
   * Deletes a menu and frees its handle in the same statement. The unique index
   * counts deleted rows, so without this a merchant could never make another
   * menu with that handle.
   */
  async remove(menu: Menu): Promise<void> {
    await this.adapter
      .table(this.tableName)
      .where('id', menu.id)
      .whereNull('deleted_at')
      .update({ handle: `deleted-${menu.id}`, deleted_at: now() });
  }
}

interface BlogRow extends Record<string, unknown> {
  id: string;
  handle: string;
  title: string;
  comment_policy: string;
  version: number;
}

export class SqlBlogRepository extends SqlAggregateRepository<Blog, BlogRow> {
  protected readonly tableName = 'blogs';
  protected readonly resource: ResourceDefinition = blogResource;
  protected readonly operation = 'content.blogs';

  protected toDomain(row: BlogRow): Blog {
    return {
      id: row.id,
      handle: row.handle,
      title: row.title,
      commentPolicy: row.comment_policy as Blog['commentPolicy'],
      version: Number(row.version),
    };
  }

  protected toColumns(entity: Blog): Record<string, unknown> {
    return {
      handle: entity.handle,
      title: entity.title,
      comment_policy: entity.commentPolicy,
    };
  }
}

interface BlogPostRow extends Record<string, unknown> {
  id: string;
  handle: string;
  blog_id: string;
  title: string;
  body: string | null;
  excerpt: string | null;
  author: string | null;
  status: string;
  published_at: string | Date | null;
  version: number;
}

export class SqlBlogPostRepository extends SqlAggregateRepository<BlogPost, BlogPostRow> {
  protected readonly tableName = 'blog_posts';
  protected readonly resource: ResourceDefinition = blogPostResource;
  protected readonly operation = 'content.blog_posts';

  protected toDomain(row: BlogPostRow): BlogPost {
    return {
      id: row.id,
      handle: row.handle,
      blogId: row.blog_id,
      title: row.title,
      body: row.body ?? '',
      excerpt: row.excerpt,
      author: row.author,
      status: row.status as BlogPost['status'],
      publishedAt: row.published_at ? new Date(row.published_at as string) : null,
      version: Number(row.version),
    };
  }

  protected toColumns(entity: BlogPost): Record<string, unknown> {
    return {
      handle: entity.handle,
      blog_id: entity.blogId,
      title: entity.title,
      body: entity.body,
      excerpt: entity.excerpt,
      author: entity.author,
      status: entity.status,
      published_at: entity.publishedAt,
    };
  }
}

// --- metaobject definitions ---------------------------------------------------

interface DefinitionRow extends Record<string, unknown> {
  id: string;
  type: string;
  name: string;
  description: string | null;
  fields: unknown;
  display_name_key: string | null;
  version: number;
}

export class SqlDefinitionRepository
  extends SqlAggregateRepository<MetaobjectDefinition, DefinitionRow>
  implements DefinitionRepository
{
  protected readonly tableName = 'metaobject_definitions';
  protected readonly resource: ResourceDefinition = metaobjectDefinitionResource;
  protected readonly operation = 'content.metaobject-definitions';

  protected toDomain(row: DefinitionRow): MetaobjectDefinition {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      description: row.description,
      fields: parseJsonArray<MetaobjectFieldDefinition>(row.fields),
      displayNameKey: row.display_name_key,
      version: Number(row.version),
    };
  }

  protected toColumns(entity: MetaobjectDefinition): Record<string, unknown> {
    return {
      // The type doubles as the handle: it is already the stable, unique,
      // URL-safe name a merchant refers to the content type by, and the base
      // entity enforces one handle per store.
      handle: entity.type,
      type: entity.type,
      name: entity.name,
      description: entity.description,
      fields: JSON.stringify(entity.fields),
      display_name_key: entity.displayNameKey,
    };
  }

  async findByType(type: string): Promise<MetaobjectDefinition | null> {
    const row = await this.adapter
      .table<DefinitionRow>(this.tableName)
      .where('type', type)
      .whereNull('deleted_at')
      .first();
    return row ? this.toDomain(row) : null;
  }
}

// --- metaobject entries --------------------------------------------------------

interface EntryRow extends Record<string, unknown> {
  id: string;
  definition_id: string;
  handle: string;
  values: unknown;
  status: string;
  version: number;
}

export class SqlEntryRepository
  extends SqlAggregateRepository<MetaobjectEntry, EntryRow>
  implements EntryRepository
{
  protected readonly tableName = 'metaobject_entries';
  protected readonly resource: ResourceDefinition = metaobjectEntryResource;
  protected readonly operation = 'content.metaobject-entries';

  protected toDomain(row: EntryRow): MetaobjectEntry {
    const values = parseJsonColumn(row.values);
    return {
      id: row.id,
      definitionId: row.definition_id,
      handle: row.handle,
      values: (values && typeof values === 'object' ? values : {}) as Record<string, unknown>,
      status: row.status as MetaobjectEntry['status'],
      version: Number(row.version),
    };
  }

  protected toColumns(entity: MetaobjectEntry): Record<string, unknown> {
    return {
      definition_id: entity.definitionId,
      handle: entity.handle,
      values: JSON.stringify(entity.values),
      status: entity.status,
    };
  }

  /**
   * Entries of one type. The definition filter is applied here rather than left
   * to the caller: an entry list that accidentally spanned two types would
   * render each row's values against the wrong field definitions, which looks
   * like corrupted data rather than a bad query.
   */
  async listFor(definitionId: string, query: ListQuery): Promise<Connection<MetaobjectEntry>> {
    return this.list({
      ...query,
      filters: [
        ...(query.filters ?? []),
        { field: 'definitionId', operator: ':', value: definitionId },
      ],
    });
  }

  async countFor(definitionId: string): Promise<number> {
    return this.adapter
      .table(this.tableName)
      .where('definition_id', definitionId)
      .whereNull('deleted_at')
      .count();
  }

  /**
   * Handles are unique per STORE, not per definition, so the definition does not
   * narrow the search. Scoping it would let two content types both settle on
   * "acme" and fail at insert instead of disambiguating to "acme-2".
   */
  async takenHandlesFor(_definitionId: string, prefix: string): Promise<ReadonlySet<string>> {
    return this.takenHandles(prefix);
  }
}

export * from './sql-seo.repository';
export * from './sql-blog-addresses.repository';

