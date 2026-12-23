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
 * an image field is covered by declaring it. Reads by table name rather than
 * through another module's repository: this asks one question of text, and owns
 * none of it. Layer: infrastructure.
 */

import type { EntityDeclaration, ResourceDefinition } from '@deservefirst/contracts';

import { Query, asText, col, escapeLikeTerm, like, or, type Condition } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { filesNamedIn, type FoundUsage, type UsageKind, type UsageSource } from '../application/ports';

const BATCH = 200;
const TEXTUAL = new Set(['string', 'text', 'richtext', 'json', 'file']);

/** The entities whose text is worth reading, and what a merchant calls them. */
const KINDS: Readonly<Record<string, UsageKind>> = {
  BlogPost: 'post',
  Page: 'page',
  Policy: 'policy',
  Product: 'product',
  Collection: 'collection',
  Blog: 'other',
  MetaobjectEntry: 'other',
};

interface Place {
  readonly table: string;
  readonly columns: readonly string[];
  /** The column naming the record this row belongs to. */
  readonly owner: string;
  readonly softDelete: boolean;
}

export interface UsageSpec {
  readonly kind: UsageKind;
  readonly table: string;
  readonly title: string;
  readonly parent: string | null;
  readonly places: readonly Place[];
}

const snake = (name: string): string => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

export function usageSpecsFrom(
  entities: readonly EntityDeclaration[],
  resources: readonly ResourceDefinition[],
): readonly UsageSpec[] {
  const specs: UsageSpec[] = [];
  for (const entity of entities) {
    const kind = KINDS[entity.name];
    const resource = resources.find((candidate) => candidate.entity === entity.name);
    if (!kind || !resource) continue;

    const has = (name: string) => resource.fields.some((field) => field.name === name);
    const own = resource.fields.filter((field) => TEXTUAL.has(field.type)).map((field) => snake(field.name));
    const places: Place[] = [{ table: entity.tableName, columns: own, owner: 'id', softDelete: true }];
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
      kind,
      table: entity.tableName,
      title: has('title') ? 'title' : 'handle',
      parent: has('blogId') ? 'blog_id' : null,
      places,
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
      storeScopedTables: [...new Set([spec.table, ...spec.places.map((place) => place.table)])],
    });
  }

  async find(storeId: string, files: readonly string[] | null): Promise<readonly FoundUsage[]> {
    const wanted = files === null ? null : new Set(files);
    if (wanted?.size === 0) return [];
    /** Owner id to the files it shows. */
    const owners = new Map<string, Set<string>>();

    for (const place of this.spec.places) {
      for await (const row of this.rowsIn(storeId, place, files)) {
        const text = place.columns.map((_, index) => String(row[`c${index}`] ?? '')).join('\n');
        for (const file of filesNamedIn(text, storeId)) {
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
     * Narrowed to the named files, or to anything holding one of this store's
     * file addresses. Escaped, because `_` in a store id is a wildcard here.
     */
    const terms = files ?? [`/files/${storeId}/files/`];
    const mentions: Condition[] = place.columns.flatMap((column) =>
      terms.map((term) => like(asText(column), `%${escapeLikeTerm(term)}%`)),
    );
    let after = '';
    for (;;) {
      const query = this.query
        .forStore(storeId)
        .table<Record<string, unknown>>(place.table)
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
      const query = this.query
        .forStore(storeId)
        .table<Record<string, unknown>>(this.spec.table)
        .select(...new Set(['id', this.spec.title, ...(this.spec.parent ? [this.spec.parent] : [])]))
        .whereIn('id', ids.slice(from, from + BATCH))
        .whereNull('deleted_at');
      for (const row of await query.get()) {
        for (const file of owners.get(String(row.id)) ?? []) {
          found.push({
            kind: this.kind,
            id: String(row.id),
            parentId: this.spec.parent ? String(row[this.spec.parent] ?? '') || null : null,
            title: String(row[this.spec.title] ?? ''),
            file,
          });
        }
      }
    }
    return found;
  }
}
