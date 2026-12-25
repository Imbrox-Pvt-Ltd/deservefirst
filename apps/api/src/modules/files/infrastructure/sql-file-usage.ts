/**
 * Files · infrastructure/sql-file-usage.ts
 * Which posts, pages and products show a file.
 *
 * Read from the content rather than kept as a table of links. A link table is
 * right only while every writer remembers it — an import, an app, a restored
 * revision — and the one that forgets is the one that lets somebody delete a
 * picture the home page is using.
 *
 * The columns come from the declared resources, so a content module that adds
 * an image field is covered by declaring it. Custom fields are read for every
 * entity that has them, whether or not the library has a word for that entity.
 *
 * Reads by table name rather than through another module's repository: this asks
 * one question of text, and owns none of it. Layer: infrastructure.
 */

import type { EntityDeclaration, ResourceDefinition } from '@deservefirst/contracts';

import type { Reach } from '../../../core/entity-toolkit';
import { resolveToolkit } from '../../../core/entity-toolkit/toolkit';
import { Query, asText, col, escapeLikeTerm, like, or, type Condition } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import type { FoundUsage, UsageKind, UsageSource } from '../application/ports';
import { fileIdsLinkedIn, idsIn } from '../domain';

const BATCH = 200;
const TEXTUAL = new Set(['string', 'text', 'richtext', 'json', 'file']);

/** The entities whose text is worth reading, and what a merchant calls them. */
const KINDS: Readonly<Record<string, UsageKind>> = {
  BlogPost: 'post',
  Page: 'page',
  Policy: 'policy',
  Product: 'product',
  Collection: 'collection',
  Blog: 'blog',
  MetaobjectEntry: 'metaobject',
};

interface Place {
  readonly table: string;
  readonly columns: readonly string[];
  /** Those that may name a file by its id alone, with no address around it. */
  readonly references?: readonly string[];
  /** The column naming the record this row belongs to. */
  readonly owner: string;
  readonly softDelete: boolean;
}

export interface UsageSpec {
  readonly kind: UsageKind;
  readonly table: string;
  /** The columns a record is named by: the first that is not empty is shown. */
  readonly titles: readonly string[];
  readonly parent: string | null;
  readonly places: readonly Place[];
  /** What says whether readers see the record, when it can be a draft. */
  readonly state?: readonly string[];
}

/** Anything that is not known to be hidden is taken as shown. */
function reachOf(row: Readonly<Record<string, unknown>>): Reach {
  const later = (value: unknown) =>
    value !== null && value !== undefined && new Date(value as string | Date).getTime() > Date.now();
  if (row.status === 'draft') return row.scheduled_at ? 'scheduled' : 'draft';
  if (row.status === undefined) return 'always';
  return later(row.published_at) ? 'scheduled' : 'live';
}

const snake = (name: string): string => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** The home page's sharing image. One row per store, with no resource to declare it. */
export const PREFERENCES_USAGE: UsageSpec = {
  kind: 'preferences',
  table: 'storefront_preferences',
  titles: ['home_title'],
  parent: null,
  places: [
    {
      table: 'storefront_preferences',
      columns: ['social_image_file_id'],
      references: ['social_image_file_id'],
      owner: 'id',
      softDelete: true,
    },
  ],
};

/** The store's own row: its brand, and the fields on the shop itself. */
export const SHOP_USAGE: UsageSpec = {
  kind: 'shop',
  table: 'stores',
  titles: ['name'],
  parent: null,
  places: [
    { table: 'stores', columns: ['brand'], references: ['brand'], owner: 'id', softDelete: true },
    { table: 'stores_metafields', columns: ['value'], references: ['value'], owner: 'owner_id', softDelete: false },
  ],
};

export function usageSpecsFrom(
  entities: readonly EntityDeclaration[],
  resources: readonly ResourceDefinition[],
): readonly UsageSpec[] {
  const specs: UsageSpec[] = [];
  for (const entity of entities) {
    // Not one of a store's records but the store, which SHOP_USAGE reads.
    if (entity.tableName === SHOP_USAGE.table) continue;
    const kind = KINDS[entity.name];
    const { metafields } = resolveToolkit(entity);
    const resource = resources.find((candidate) => candidate.entity === entity.name);
    if (!(kind && resource) && !metafields) continue;

    const has = (name: string) => resource?.fields.some((field) => field.name === name) ?? false;
    const places: Place[] = [];
    if (kind && resource) {
      const own = resource.fields.filter((field) => TEXTUAL.has(field.type));
      places.push({
        table: entity.tableName,
        columns: own.map((field) => snake(field.name)),
        references: own
          .filter((field) => field.type === 'json' || field.type === 'file' || field.name.endsWith('FileId'))
          .map((field) => snake(field.name)),
        owner: 'id',
        softDelete: true,
      });
    }
    if (metafields) {
      places.push({
        table: `${entity.tableName}_metafields`, columns: ['value'], references: ['value'], owner: 'owner_id', softDelete: false,
      });
    }
    if (entity.toolkit?.seo) {
      places.push({ table: `${entity.tableName}_seo`, columns: ['og_image_url'], owner: 'owner_id', softDelete: false });
    }
    if (entity.translatableFields?.length) {
      places.push({ table: `${entity.tableName}_translations`, columns: ['value'], owner: 'owner_id', softDelete: false });
    }
    if (entity.name === 'Product' && entities.some((other) => other.tableName === 'product_images')) {
      places.push({ table: 'product_images', columns: ['src'], owner: 'product_id', softDelete: true });
    }
    specs.push({
      kind: kind ?? 'other',
      table: entity.tableName,
      titles: ['title', 'name', 'displayName', 'handle'].filter(has).map(snake),
      parent: has('blogId') ? 'blog_id' : entity.name === 'MetaobjectEntry' ? 'definition_id' : null,
      places,
      ...(has('status')
        ? { state: ['status', 'publishedAt', 'scheduledAt'].filter(has).map(snake) }
        : {}),
    });
  }
  return specs;
}

export class SqlFileUsageSource implements UsageSource {
  readonly kind: UsageKind;
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly spec: UsageSpec,
  ) {
    this.kind = spec.kind;
    this.query = new Query(executor, dialect, {
      storeScopedTables: [...new Set([spec.table, ...spec.places.map((place) => place.table)])].filter((table) => table !== SHOP_USAGE.table),
    });
  }

  /** A table's rows in one store. The store's own row has its id where the others have `store_id`. */
  private rowsOf(storeId: string, table: string) {
    return table === SHOP_USAGE.table
      ? this.query.table<Record<string, unknown>>(table, { scope: 'none' }).where('id', storeId)
      : this.query.forStore(storeId).table<Record<string, unknown>>(table);
  }

  async find(storeId: string, files: readonly string[] | null): Promise<readonly FoundUsage[]> {
    if (files?.length === 0) return [];
    const wanted = files && new Set(files);
    /** Owner id to the files it shows. */
    const owners = new Map<string, Set<string>>();

    for (const place of this.spec.places) {
      for await (const row of this.rowsIn(storeId, place, files)) {
        const named = place.columns.flatMap((column, index) => {
          const text = String(row[`c${index}`] ?? '');
          return place.references?.includes(column) ? idsIn(text) : fileIdsLinkedIn(text, storeId);
        });
        for (const file of named) {
          if (wanted && !wanted.has(file)) continue;
          const id = String(row.owner);
          owners.set(id, (owners.get(id) ?? new Set()).add(file));
        }
      }
    }
    return this.described(storeId, owners);
  }

  private async *rowsIn(storeId: string, place: Place, files: readonly string[] | null) {
    /**
     * Narrowed to the named files, or to anything that could hold one.
     * Escaped, because `_` in a store id is a wildcard here.
     */
    const mentions: Condition[] = place.columns.flatMap((column) => {
      const text = asText(column);
      if (files) return files.map((id) => like(text, `%${escapeLikeTerm(id)}%`));
      // Four hyphens is the least an id can have; the row is then read properly.
      if (place.references?.includes(column)) return [like(text, '%-%-%-%-%')];
      return [like(text, `%${escapeLikeTerm(`/files/${storeId}/files/`)}%`)];
    });
    let after = '';
    for (;;) {
      const query = this.rowsOf(storeId, place.table)
        .select(
          { expression: col('id'), alias: 'row_id' },
          { expression: col(place.owner), alias: 'owner' },
          ...place.columns.map((column, index) => ({ expression: asText(column), alias: `c${index}` })),
        )
        .where('id', '>', after)
        .whereCondition(or(...mentions));
      if (place.softDelete) query.whereNull('deleted_at');
      const rows = await query.orderBy('id', 'ASC').limit(BATCH).get();
      yield* rows;
      if (rows.length < BATCH) return;
      after = String(rows.at(-1)!.row_id);
    }
  }

  /** Titles, and with them the check that the record itself still exists. */
  private async described(
    storeId: string,
    owners: ReadonlyMap<string, ReadonlySet<string>>,
  ): Promise<readonly FoundUsage[]> {
    const ids = [...owners.keys()];
    const found: FoundUsage[] = [];
    for (let from = 0; from < ids.length; from += BATCH) {
      const query = this.rowsOf(storeId, this.spec.table)
        .select(...new Set(['id', ...this.spec.titles, ...(this.spec.parent ? [this.spec.parent] : []), ...(this.spec.state ?? [])]))
        .whereIn('id', ids.slice(from, from + BATCH))
        .whereNull('deleted_at');
      for (const row of await query.get()) {
        for (const file of owners.get(String(row.id)) ?? []) {
          found.push({
            kind: this.kind,
            id: String(row.id),
            parentId: this.spec.parent ? String(row[this.spec.parent] ?? '') || null : null,
            title: String(this.spec.titles.map((column) => row[column]).find(Boolean) ?? ''),
            reach: reachOf(row),
            file,
          });
        }
      }
    }
    return found;
  }
}
