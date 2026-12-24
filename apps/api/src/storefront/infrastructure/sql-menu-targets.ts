/**
 * Storefront · infrastructure/sql-menu-targets.ts
 * The records a menu can point at: found by id, searched by name.
 *
 * One reader for the storefront and for the menu editor, so "a visitor can open
 * this" is decided once. Its visibility rules are the storefront's own: a page
 * and a product by status, a post also by its date and its blog, a policy by
 * having any text. A type and an entry need a page to be linked to at all.
 * Layer: infrastructure.
 */

import { entryPath, publishesPages } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { Query, as, col, compare, like, or } from '../../core/query';
import { requireStoreContext } from '../../core/tenant-context';
import type { ProductTranslationRow } from '../api/storefront-ports';
import { normaliseSearchTerm, SEARCH_LIMIT } from '../domain';
import { onUnlessOff, PAGES_OF_TYPE, TYPE_OF_ENTRY } from './sql-custom-data';
import { SqlCurrentHandles } from './sql-current-handles';

export type MenuTargetType = 'collection' | 'product' | 'page' | 'blog' | 'article' | 'policy' | 'content_type' | 'entry';

export interface MenuTarget {
  readonly type: MenuTargetType;
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly visible: boolean;
}

type Row = Record<string, unknown>;

const TABLES: Readonly<Record<MenuTargetType, { table: string; moduleId: string; path: string }>> = {
  collection: { table: 'collections', moduleId: 'catalog', path: '/collections' },
  product: { table: 'products', moduleId: 'catalog', path: '/products' },
  page: { table: 'pages', moduleId: 'content', path: '/pages' },
  blog: { table: 'blogs', moduleId: 'content', path: '/blogs' },
  article: { table: 'blog_posts', moduleId: 'content', path: '/blogs' },
  policy: { table: 'policies', moduleId: 'content', path: '/policies' },
  content_type: { table: 'metaobject_definitions', moduleId: 'content', path: '/pages' },
  entry: { table: 'metaobject_entries', moduleId: 'content', path: '/pages' },
};

const TYPES = Object.keys(TABLES) as readonly MenuTargetType[];

export class SqlMenuTargets {
  private readonly query: Query;
  private readonly handles: SqlCurrentHandles;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    /** Whether the store in context has a module. */
    private readonly hasModule: (storeId: string, moduleId: string) => Promise<boolean>,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.handles = new SqlCurrentHandles(executor, dialect);
    this.query = new Query(executor, dialect, {
      storeScopedTables: [...TYPES.map((type) => TABLES[type].table), 'menus', 'menus_translations'],
    });
  }

  /** Every menu of the store in context, whole. */
  async menus(): Promise<
    readonly {
      readonly id: string;
      readonly handle: string;
      readonly earlier?: readonly string[];
      readonly title: string;
      readonly items: unknown;
    }[]
  > {
    const storeId = String(requireStoreContext('storefront.menus').storeId);
    if (!(await this.hasModule(storeId, 'content'))) return [];
    const [rows, earlier] = await Promise.all([
      this.query
        .table<Row>('menus')
        .select('id', 'handle', 'title', 'items')
        .whereNull('deleted_at')
        .get(),
      this.handles.ofMenus(),
    ]);
    return rows.map((row) => ({
      id: String(row.id),
      handle: String(row.handle),
      ...(earlier.has(String(row.id)) ? { earlier: earlier.get(String(row.id))! } : {}),
      title: String(row.title),
      items: typeof row.items === 'string' ? (JSON.parse(row.items) as unknown) : row.items,
    }));
  }

  async translations(locales: readonly string[]): Promise<readonly ProductTranslationRow[]> {
    const rows = await this.query
      .table<Row>('menus_translations')
      .select('owner_id', 'field', 'locale', 'value', 'status', 'outdated')
      .whereIn('locale', [...locales])
      .get();
    return rows.map((row) => ({
      ownerId: String(row.owner_id),
      field: String(row.field),
      locale: String(row.locale),
      value: String(row.value ?? ''),
      status: String(row.status),
      outdated: Boolean(row.outdated),
    }));
  }

  async offered(): Promise<readonly MenuTargetType[]> {
    const storeId = String(requireStoreContext('storefront.menu-targets').storeId);
    const [catalog, content] = await Promise.all([
      this.hasModule(storeId, 'catalog'),
      this.hasModule(storeId, 'content'),
    ]);
    return TYPES.filter((type) => (TABLES[type].moduleId === 'catalog' ? catalog : content));
  }

  /** One query per kind present, whatever the menu's size. */
  async resolve(
    refs: readonly { readonly type: MenuTargetType; readonly id: string }[],
  ): Promise<ReadonlyMap<string, MenuTarget>> {
    const found = new Map<string, MenuTarget>();
    await Promise.all(
      TYPES.map(async (type) => {
        const ids = refs.filter((ref) => ref.type === type).map((ref) => ref.id);
        if (ids.length === 0) return;
        const rows = await this.rows(type).whereIn(column(type, 'id'), ids).get();
        for (const row of rows) found.set(`${type}:${String(row.id)}`, this.toTarget(type, row));
      }),
    );
    return found;
  }

  async search(type: MenuTargetType, term: string): Promise<readonly MenuTarget[]> {
    if (!(await this.offered()).includes(type)) return [];
    const query = this.rows(type).orderBy(column(type, 'title'), 'ASC').limit(SEARCH_LIMIT);
    if (type === 'content_type' || type === 'entry') query.whereCondition(PAGES_OF_TYPE('d'));
    const wanted = normaliseSearchTerm(term);
    if (wanted !== '') {
      const pattern = `%${wanted}%`;
      query.whereCondition(
        or(like(col(column(type, 'title')), pattern), like(col(column(type, 'handle')), pattern)),
      );
    }
    return (await query.get()).map((row) => this.toTarget(type, row));
  }

  private rows(type: MenuTargetType) {
    const { table } = TABLES[type];
    if (type === 'article') {
      // A post's address carries its blog's handle, and a post whose blog is
      // gone has no address at all.
      return this.query
        .table<Row>(table, { alias: 'a' })
        .select(
          as(col('a.id'), 'id'),
          as(col('a.handle'), 'handle'),
          as(col('a.title'), 'title'),
          as(col('a.status'), 'status'),
          as(col('a.published_at'), 'published_at'),
          as(col('b.handle'), 'blog_handle'),
        )
        .join('blogs', compare(col('b.id'), '=', col('a.blog_id')), 'b')
        .where('b.store_id', String(requireStoreContext('storefront.menu-targets').storeId))
        .whereNull('b.deleted_at')
        .whereNull('a.deleted_at');
    }
    if (type === 'content_type') {
      return this.query
        .table<Row>(table, { alias: 'd' })
        .select(
          as(col('d.id'), 'id'),
          as(col('d.address'), 'handle'),
          as(col('d.name'), 'title'),
          ...PAGE_SWITCHES(),
        )
        .whereNull('d.deleted_at');
    }
    if (type === 'entry') {
      return this.query
        .table<Row>(table, { alias: 'e' })
        .select(
          as(col('e.id'), 'id'),
          as(col('e.handle'), 'handle'),
          as(col('e.display_name'), 'title'),
          as(col('e.status'), 'status'),
          as(col('e.published_at'), 'published_at'),
          ...PAGE_SWITCHES(),
        )
        .join('metaobject_definitions', TYPE_OF_ENTRY(), 'd')
        .whereNull('d.deleted_at')
        .whereNull('e.deleted_at');
    }
    const extra =
      type === 'page' || type === 'product' ? ['status'] : type === 'policy' ? ['body'] : [];
    return this.query
      .table<Row>(table)
      .select('id', 'handle', 'title', ...extra)
      .whereNull('deleted_at');
  }

  private toTarget(type: MenuTargetType, row: Row): MenuTarget {
    const handle = String(row.handle);
    const { path } = TABLES[type];
    return {
      type,
      id: String(row.id),
      title: String(row.title || handle),
      url:
        type === 'article'
          ? `${path}/${String(row.blog_handle)}/${handle}`
          : type === 'entry'
            ? entryPath(String(row.address ?? ''), handle)
            : `${path}/${handle}`,
      visible: this.visible(type, row),
    };
  }

  private isDue(row: Row): boolean {
    if (row.status !== 'published' || !row.published_at) return false;
    return new Date(row.published_at as string | Date).getTime() <= this.now().getTime();
  }

  private visible(type: MenuTargetType, row: Row): boolean {
    switch (type) {
      case 'page':
        return row.status === 'published';
      case 'product':
        return row.status === 'active';
      case 'article':
        return this.isDue(row);
      case 'content_type':
        return hasPages(row);
      case 'entry':
        return hasPages(row) && this.isDue(row);
      case 'policy':
        return String(row.body ?? '').trim() !== '';
      default:
        return true;
    }
  }
}

function column(type: MenuTargetType, name: string): string {
  switch (type) {
    case 'article':
      return `a.${name}`;
    case 'content_type':
      return `d.${name === 'title' ? 'name' : name === 'handle' ? 'address' : name}`;
    case 'entry':
      return `e.${name === 'title' ? 'display_name' : name}`;
    default:
      return name;
  }
}

/** What says whether a type has pages, of the type joined as `d`. */
const PAGE_SWITCHES = () => [
  as(col('d.address'), 'address'),
  as(col('d.has_pages'), 'has_pages'),
  as(col('d.on_storefront'), 'on_storefront'),
];

const hasPages = (row: Row): boolean =>
  publishesPages({
    hasPages: Boolean(row.has_pages),
    onStorefront: onUnlessOff(row.on_storefront),
    address: row.address ? String(row.address) : null,
  });
