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

import {
  isEntryOrder,
  NEW_CONTENT_TYPE,
  type Connection,
  type ListQuery,
  type ResourceDefinition,
} from '@deservefirst/contracts';

import { SqlAggregateRepository, parseJsonArray, parseJsonColumn } from '../../../core/database';
import { Query, col, compare, escapeLikeTerm, exists, jsonHas, jsonWithout, like, now } from '../../../core/query';
import { randomUUID } from 'node:crypto';
import type { PageRevision } from '../application';
import { snapshotFrom } from './field-snapshot';
import { recordEarlierHandle } from './sql-earlier-handles';
import { changeFieldTypes, whileTypeStands } from './sql-field-type-change';
import { requireStoreContext } from '../../../core/tenant-context';
import type { ListRefinement, QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import {
  policyResource,
  menuResource,
  metaobjectDefinitionResource,
  metaobjectEntryResource,
  pageResource,
} from '../contracts';
import { StaleWriteError } from '../../../core/entity-toolkit';
import type {
  FieldTypeChange,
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

  /** Gives the address back: the unique index covers deleted rows too. */
  override async softDelete(id: string): Promise<void> {
    await this.adapter
      .table('pages')
      .where('id', id)
      .whereNull('deleted_at')
      .update({ handle: `deleted--${id}`, deleted_at: now() });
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
      customFields: snapshotFrom(row.custom_fields),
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
        custom_fields: revision.customFields ? JSON.stringify(revision.customFields) : null,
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

// --- menus -----------------------------------------------------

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

// --- metaobject definitions ---------------------------------------------------

interface DefinitionRow extends Record<string, unknown> {
  id: string;
  type: string;
  name: string;
  description: string | null;
  fields: unknown;
  display_name_key: string | null;
  hidden_fields: unknown;
  has_pages: unknown;
  address: string | null;
  list_title: string | null;
  entry_order: string | null;
  list_template_suffix: string | null;
  seo_title_key: string | null;
  seo_description_key: string | null;
  thumbnail_key: string | null;
  on_storefront: unknown;
  translatable: unknown;
  version: number;
}

/** Null is a type from before the switch, which behaves as it did: on. */
const onUnlessOff = (value: unknown): boolean => value === null || value === undefined || Boolean(value);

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
      hiddenFields: parseJsonArray<MetaobjectFieldDefinition>(row.hidden_fields),
      settings: {
        hasPages: Boolean(row.has_pages),
        address: row.address,
        listTitle: row.list_title,
        order: isEntryOrder(row.entry_order) ? row.entry_order : NEW_CONTENT_TYPE.order,
        listTemplateSuffix: row.list_template_suffix,
        seoTitleKey: row.seo_title_key,
        seoDescriptionKey: row.seo_description_key,
        thumbnailKey: row.thumbnail_key,
        onStorefront: onUnlessOff(row.on_storefront),
        translatable: onUnlessOff(row.translatable),
      },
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
      hidden_fields: JSON.stringify(entity.hiddenFields),
      has_pages: entity.settings.hasPages,
      address: entity.settings.address,
      list_title: entity.settings.listTitle,
      entry_order: entity.settings.order,
      list_template_suffix: entity.settings.listTemplateSuffix,
      seo_title_key: entity.settings.seoTitleKey,
      seo_description_key: entity.settings.seoDescriptionKey,
      thumbnail_key: entity.settings.thumbnailKey,
      on_storefront: entity.settings.onStorefront,
      translatable: entity.settings.translatable,
    };
  }

  /** The same write as `update`, as a part of somebody's transaction. */
  async updateWithin(tx: Query, entity: MetaobjectDefinition, expectedVersion: number): Promise<void> {
    const affected = await tx
      .table(this.tableName)
      .where('id', entity.id)
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({ ...(this.toColumns(entity) as Record<string, never>), version: entity.version, updated_at: now() });
    if (affected === 0) throw new StaleWriteError(this.resource.name, entity.id, expectedVersion, entity.version);
  }

  async count(): Promise<number> {
    return this.adapter.table(this.tableName).whereNull('deleted_at').count();
  }

  async findByAddress(address: string): Promise<MetaobjectDefinition | null> {
    const row = await this.adapter
      .table<DefinitionRow>(this.tableName)
      .where('address', address)
      .whereNull('deleted_at')
      .first();
    return row ? this.toDomain(row) : null;
  }

  /** Frees the type's key and its address: the unique indexes count deleted rows. */
  override async softDelete(id: string): Promise<void> {
    await this.adapter
      .table(this.tableName)
      .where('id', id)
      .whereNull('deleted_at')
      .update({ deleted_at: now(), handle: null, address: null });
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
  published_at: Date | string | null;
  announced_at: Date | string | null;
  author_user_id: string | null;
  author_name: string | null;
  template_suffix: string | null;
  display_name: string | null;
  search_text: string | null;
  version: number;
}

const dateOrNull = (value: Date | string | null | undefined): Date | null => (value ? new Date(value) : null);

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
      publishedAt: dateOrNull(row.published_at),
      announcedAt: dateOrNull(row.announced_at),
      authorUserId: row.author_user_id,
      authorName: row.author_name,
      templateSuffix: row.template_suffix,
      displayName: row.display_name,
      searchText: row.search_text,
      version: Number(row.version),
    };
  }

  protected toColumns(entity: MetaobjectEntry): Record<string, unknown> {
    return {
      definition_id: entity.definitionId,
      handle: entity.handle,
      values: JSON.stringify(entity.values),
      status: entity.status,
      published_at: entity.publishedAt,
      announced_at: entity.announcedAt,
      author_user_id: entity.authorUserId,
      author_name: entity.authorName,
      template_suffix: entity.templateSuffix,
      display_name: entity.displayName,
      search_text: entity.searchText,
    };
  }

  /** Tables an entry is written together with. */
  private get withItsType(): Query {
    return new Query(this.executor, this.dialect, { storeScopedTables: [this.tableName, 'metaobject_definitions', 'earlier_handles'] });
  }

  override async insert(entry: MetaobjectEntry, checkedAgainst: readonly MetaobjectFieldDefinition[] = []): Promise<MetaobjectEntry> {
    return whileTypeStands(this.withItsType, entry, checkedAgainst, async (tx) => {
      await tx.table(this.tableName).insert([{ id: entry.id, ...(this.toColumns(entry) as Record<string, never>), version: entry.version }]);
      return entry;
    });
  }

  /**
   * `was` is the handle the entry had. When this save changes it, the old one is
   * recorded in the same transaction: a theme that says it finds the entry still.
   */
  override async update(
    entry: MetaobjectEntry,
    expectedVersion: number,
    checkedAgainst: readonly MetaobjectFieldDefinition[] = [],
    was: string | null = null,
  ): Promise<MetaobjectEntry> {
    return whileTypeStands(this.withItsType, entry, checkedAgainst, async (tx) => {
      const affected = await tx
        .table(this.tableName)
        .where('id', entry.id)
        .where('version', expectedVersion)
        .whereNull('deleted_at')
        .update({ ...(this.toColumns(entry) as Record<string, never>), version: entry.version, updated_at: now() });
      if (affected === 0) throw new StaleWriteError(this.resource.name, entry.id, expectedVersion, entry.version);
      if (was && was !== entry.handle) {
        await recordEarlierHandle(tx, { kind: 'entry', scope: entry.definitionId, was, subjectId: entry.id });
      }
      return entry;
    });
  }

  async changeFieldTypes(next: MetaobjectDefinition, expectedVersion: number, changes: readonly FieldTypeChange[]) {
    const types = new SqlDefinitionRepository(this.executor, this.dialect);
    return changeFieldTypes(this.withItsType, next, changes, {
      toEntry: (row) => this.toDomain(row as EntryRow),
      writeType: (tx) => types.updateWithin(tx, next, expectedVersion),
    });
  }

  /**
   * Entries of one type. The definition filter is applied here rather than left
   * to the caller: an entry list that accidentally spanned two types would
   * render each row's values against the wrong field definitions, which looks
   * like corrupted data rather than a bad query.
   */
  async listFor(
    definitionId: string,
    query: ListQuery,
    narrowed: Omit<ListRefinement, 'query'> = {},
  ): Promise<Connection<MetaobjectEntry>> {
    const filters = [...(query.filters ?? []), { field: 'definitionId', operator: ':', value: definitionId } as const];
    return this.list({ ...query, filters }, narrowed.conditions, narrowed);
  }

  async countFor(definitionId: string): Promise<number> {
    return this.adapter
      .table(this.tableName)
      .where('definition_id', definitionId)
      .whereNull('deleted_at')
      .count();
  }

  async reachOf(definitionId: string, at: Date): Promise<'live' | 'scheduled' | 'draft'> {
    const published = () =>
      this.adapter.table(this.tableName).where('definition_id', definitionId).where('status', 'published').whereNull('deleted_at');
    const [all, toCome] = await Promise.all([published().count(), published().where('published_at', '>', at).count()]);
    return all > toCome ? 'live' : toCome > 0 ? 'scheduled' : 'draft';
  }

  /** This store's entries among these ids. A deleted one is not among them. */
  async withIds(ids: readonly string[]): Promise<readonly MetaobjectEntry[]> {
    if (ids.length === 0) return [];
    const rows = await this.adapter
      .table<EntryRow>(this.tableName)
      .whereIn('id', [...ids])
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /**
   * Entries of one type to choose from, the ones last changed first.
   *
   * What an entry is called lives inside its values, where the database cannot
   * search it the same way on both engines, so the caller matches names over a
   * bounded number of them. `handle` widens that to any entry first named so.
   */
  async newestOf(definitionId: string, limit: number, handle = ''): Promise<readonly MetaobjectEntry[]> {
    const entries = this.adapter
      .table<EntryRow>(this.tableName)
      .where('definition_id', definitionId)
      .whereNull('deleted_at');
    const rows = await (handle === '' ? entries : entries.whereContains('handle', handle))
      .orderBy('updated_at', 'DESC')
      .orderBy('id', 'ASC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async withHandles(definitionId: string, handles: readonly string[]): Promise<readonly MetaobjectEntry[]> {
    if (handles.length === 0) return [];
    const rows = await this.adapter
      .table<EntryRow>(this.tableName)
      .where('definition_id', definitionId)
      .whereIn('handle', [...handles])
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /** Handles in use in this type. Another type's do not matter: a handle is unique in its type. */
  async takenHandlesFor(definitionId: string, prefix: string): Promise<ReadonlySet<string>> {
    const rows = await this.adapter
      .table<{ handle: string }>(this.tableName)
      .select('handle')
      .where('definition_id', definitionId)
      .whereCondition(like(col('handle'), `${escapeLikeTerm(prefix)}%`))
      .get();
    return new Set(rows.map(({ handle }) => handle).filter((handle) => handle.startsWith(prefix)));
  }

  /** Frees the handle: the unique index counts deleted rows. */
  override async softDelete(id: string): Promise<void> {
    await this.adapter
      .table(this.tableName)
      .where('id', id)
      .whereNull('deleted_at')
      .update({ deleted_at: now(), handle: null });
  }

  async countHolding(definitionId: string, key: string): Promise<number> {
    return this.holding(definitionId, key).count();
  }

  async countPublishedHolding(definitionId: string, key: string): Promise<number> {
    return this.holding(definitionId, key).where('status', 'published').count();
  }

  private holding(definitionId: string, key: string) {
    return this.adapter
      .table(this.tableName)
      .where('definition_id', definitionId)
      .whereNull('deleted_at')
      .whereCondition(jsonHas('values', key));
  }

  /** Deleted entries too: they are kept, and so is what they hold. The versions stay, for open editors. */
  async eraseValues(definitionId: string, key: string): Promise<void> {
    const gone = { values: jsonWithout('values', key) };
    await this.adapter.table(this.tableName).where('definition_id', definitionId).whereCondition(jsonHas('values', key)).update(gone);

    const query = new Query(this.executor, this.dialect, { storeScopedTables: [this.tableName, 'metaobject_entry_revisions'] });
    const itsEntry = query
      .table(this.tableName)
      .select('id')
      .whereCondition(compare(col(`${this.tableName}.id`), '=', col('metaobject_entry_revisions.entry_id')))
      .where('definition_id', definitionId);
    await query
      .table('metaobject_entry_revisions')
      .whereCondition(jsonHas('values', key))
      .whereCondition(exists(itsEntry))
      .update(gone);
  }

  /** One row at a time, and only while nobody else has, as posts are claimed. */
  async claimNewlyVisible(at: Date, limit = 200): Promise<readonly MetaobjectEntry[]> {
    const rows = await this.adapter
      .table<EntryRow>(this.tableName)
      .where('status', 'published')
      .whereNull('announced_at')
      .whereNotNull('published_at')
      .where('published_at', '<=', at)
      .whereNull('deleted_at')
      .orderBy('published_at', 'ASC')
      .limit(limit)
      .get();
    const claimed: MetaobjectEntry[] = [];
    for (const row of rows) {
      const affected = await this.adapter
        .table(this.tableName)
        .where('id', row.id)
        .whereNull('announced_at')
        .update({ announced_at: at });
      if (affected > 0) claimed.push(this.toDomain(row));
    }
    return claimed;
  }

  async softDeleteAllOf(definitionId: string): Promise<void> {
    await this.adapter
      .table(this.tableName)
      .where('definition_id', definitionId)
      .whereNull('deleted_at')
      .update({ deleted_at: now(), handle: null });
  }
}

export * from './sql-field-index';
export * from './sql-field-lists';
export * from './sql-seo.repository';
export * from './sql-blog.repository';
export * from './sql-blog-post-parts.repository';
export * from './sql-entry-revisions.repository';
export * from './sql-earlier-handles';
export * from './sql-blog-addresses.repository';
export * from './sql-comment.repository';
export * from './comment-ip-hash';
export * from './sql-page-addresses';
export * from './sql-record-labels';
export * from './entry-file-reader';
export * from './sql-entry-import.repository';
export * from './sql-entry-file-names';
export * from './sql-held-field-values';
export * from './sql-field-erasures';
