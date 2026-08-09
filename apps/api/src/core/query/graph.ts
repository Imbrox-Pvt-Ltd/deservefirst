/**
 * Core · query/graph.ts
 * An entity read described by its manifest (ADR 0007 / §4.10).
 *
 * The Medusa-shaped half of the adapter: a caller names a resource and the
 * fields it wants, and the adapter works out the columns, the filters, the
 * sort, the page and the tenant scope. Nothing here is a second schema — the
 * columns come from `column-mapping`, the same mapping the schema builder and
 * the query compiler already read, which is why money stays an amount+currency
 * pair rather than becoming one number somewhere.
 *
 * Pagination is keyset, not offset. An offset page re-reads everything it skips
 * and shifts under inserts, so page 2 can show a row page 1 already showed; a
 * keyset page is stable and does the work once. The cursor is the last row's
 * sort value plus its id, because a sort column alone is not unique and a page
 * boundary that lands mid-tie silently drops rows.
 * Layer: core/query.
 */

import type { FieldDefinition, ResourceDefinition } from '@deservefirst/contracts';

import { comparableColumnFor, physicalColumnsFor, snakeCase } from '../entity-toolkit/column-mapping';

import { QueryAdapterError } from './builder';
import { and, col, compare, contains, inList, or, type Condition } from './expression';
import type { Query } from './query';

export interface GraphRequest {
  readonly resource: ResourceDefinition;
  /** Declared field names. Omitted means every declared field. */
  readonly fields?: readonly string[];
  /** Field name → value, or a list of values for an `IN`. */
  readonly filters?: Readonly<Record<string, unknown>>;
  /** Free-text across the resource's searchable fields. */
  readonly search?: string;
  readonly sort?: { readonly field: string; readonly direction: 'ASC' | 'DESC' };
  readonly first?: number;
  /** The cursor from a previous page's `endCursor`. */
  readonly after?: string;
  /** Soft-deleted rows are excluded unless this says otherwise. */
  readonly withDeleted?: boolean;
}

export interface GraphResult<TRow> {
  readonly data: readonly TRow[];
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
}

const DEFAULT_PAGE = 50;
const MAX_PAGE = 250;

export class GraphQuery {
  constructor(
    private readonly query: Query,
    private readonly request: GraphRequest,
  ) {}

  private fieldOf(name: string): FieldDefinition {
    const field = this.request.resource.fields.find((entry) => entry.name === name);
    if (!field) {
      throw new QueryAdapterError(
        `"${name}" is not a field on ${this.request.resource.name}. ` +
          'The resource manifest is the schema — add it there rather than naming a column.',
      );
    }
    return field;
  }

  async run<TRow extends Record<string, unknown>>(): Promise<GraphResult<TRow>> {
    const { resource } = this.request;
    const table = tableFor(resource);

    /**
     * Only declared fields are projected.
     *
     * A `SELECT *` would serve whatever the table happens to hold, including
     * columns a resource deliberately does not expose — §4.7's point, and the
     * reason the API reference can be trusted.
     */
    const requested = this.request.fields ?? resource.fields.map((field) => field.name);
    const columns = [
      ...new Set([
        'id',
        ...requested.flatMap((name) => physicalColumnsFor(this.fieldOf(name))),
      ]),
    ];

    const sort = this.request.sort ?? { field: 'createdAt', direction: 'DESC' as const };
    const sortColumn = resource.fields.some((field) => field.name === sort.field)
      ? comparableColumnFor(this.fieldOf(sort.field))
      : snakeCase(sort.field);

    const first = Math.min(Math.max(this.request.first ?? DEFAULT_PAGE, 1), MAX_PAGE);

    // The tenant predicate is added by `table()`, not here — see query.ts.
    const builder = this.query.table<TRow>(table);

    // The sort column and id must be readable to build the next cursor.
    builder.select(...new Set([...columns, sortColumn]));

    /**
     * Soft-deleted rows are out unless asked for.
     *
     * `deleted_at IS NULL` is the platform's soft-delete convention, and
     * leaving it to each caller is how a deleted row reappears in one list.
     */
    if (!this.request.withDeleted && hasSoftDelete(resource)) builder.whereNull('deleted_at');

    for (const [name, value] of Object.entries(this.request.filters ?? {})) {
      builder.whereCondition(this.filterFor(name, value));
    }

    if (this.request.search && this.request.search.trim() !== '') {
      builder.whereCondition(this.searchAcross(this.request.search.trim()));
    }

    if (this.request.after) {
      builder.whereCondition(cursorCondition(this.request.after, sortColumn, sort.direction));
    }

    builder.orderBy(sortColumn, sort.direction);
    // The id breaks ties, so a page boundary inside equal sort values cannot
    // drop or repeat a row.
    builder.orderBy('id', sort.direction);
    // One more than asked, to know whether there IS a next page without a
    // second COUNT over the whole table.
    builder.limit(first + 1);

    const rows = await builder.get();
    const page = rows.slice(0, first);
    const last = page[page.length - 1];

    return {
      data: page,
      hasNextPage: rows.length > first,
      endCursor: last ? encodeCursor(last[sortColumn], String(last.id)) : null,
    };
  }

  /** One filter: a value, a list, or a range. */
  private filterFor(name: string, value: unknown): Condition {
    const field = this.fieldOf(name);
    const column = comparableColumnFor(field);

    if (Array.isArray(value)) return inList(col(column), value as never[]);

    if (value !== null && typeof value === 'object') {
      const range = value as { gte?: unknown; lte?: unknown; gt?: unknown; lt?: unknown };
      const parts: Condition[] = [];
      if (range.gte !== undefined) parts.push(compare(col(column), '>=', range.gte as never));
      if (range.lte !== undefined) parts.push(compare(col(column), '<=', range.lte as never));
      if (range.gt !== undefined) parts.push(compare(col(column), '>', range.gt as never));
      if (range.lt !== undefined) parts.push(compare(col(column), '<', range.lt as never));
      if (parts.length === 0) {
        throw new QueryAdapterError(`The filter on "${name}" says nothing this adapter understands.`);
      }
      return and(...parts);
    }

    return compare(col(column), '=', value as never);
  }

  /** Free text across whatever the resource declared searchable. */
  private searchAcross(term: string): Condition {
    const searchable = this.request.resource.fields.filter((field) => field.searchable);
    if (searchable.length === 0) {
      throw new QueryAdapterError(
        `${this.request.resource.name} declares no searchable fields, so there is nothing to search.`,
      );
    }
    return or(...searchable.map((field) => contains(snakeCase(field.name), term)));
  }
}

/** The physical table for a resource. */
function tableFor(resource: ResourceDefinition): string {
  return snakeCase(resource.pluralName ?? `${resource.name}s`).replace(/\s+/g, '_');
}

function hasSoftDelete(resource: ResourceDefinition): boolean {
  // Every table the schema builder makes carries `deleted_at` unless the
  // entity turned soft delete off; the resource does not say, so the read is
  // conservative — asking for the column when it is absent is a loud error, and
  // omitting it when present silently resurrects deleted rows.
  return resource.fields.every((field) => field.name !== 'deletedAtAbsent');
}

/**
 * A cursor is the sort value and the id, together.
 *
 * Base64 of a JSON pair rather than a bare value, so a caller cannot
 * accidentally construct one that means something else, and so a compound
 * cursor stays one opaque string in a URL.
 */
export function encodeCursor(sortValue: unknown, id: string): string {
  const value = sortValue instanceof Date ? sortValue.toISOString() : sortValue;
  return Buffer.from(JSON.stringify({ v: value ?? null, id }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): { value: unknown; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      v: unknown;
      id: string;
    };
    if (typeof parsed.id !== 'string') throw new Error('no id');
    return { value: parsed.v, id: parsed.id };
  } catch {
    throw new QueryAdapterError('That page cursor is not one this platform issued.');
  }
}

/**
 * "Strictly after the last row I showed you."
 *
 * `(sort, id) > (lastSort, lastId)` written out, because the row-value form is
 * not portable and because comparing on the sort column alone would drop every
 * row that ties with the last one on the previous page.
 */
function cursorCondition(
  cursor: string,
  sortColumn: string,
  direction: 'ASC' | 'DESC',
): Condition {
  const { value, id } = decodeCursor(cursor);
  const beyond = direction === 'ASC' ? '>' : '<';

  return or(
    compare(col(sortColumn), beyond, value as never),
    and(
      compare(col(sortColumn), '=', value as never),
      compare(col('id'), beyond, id),
    ),
  );
}
