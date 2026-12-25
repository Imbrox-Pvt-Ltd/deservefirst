/**
 * Core · list-engine/keyset-page.ts
 * One page of a hand-written statement, read from where the last one ended.
 *
 * For the lists that no store owns: an operator's, and a partner's own. The
 * caller has already said whose rows these are; this only orders and cuts.
 * Layer: core.
 */

import { and, col, compare, or, type TableQuery } from '../query';
import { decodeCursor, encodeCursor, serializeSortValue } from './cursor';

export interface KeysetRequest {
  readonly direction: 'asc' | 'desc';
  readonly after: string | null;
  readonly before: string | null;
  readonly limit: number;
}

export interface KeysetPage<T> {
  readonly nodes: readonly T[];
  readonly pageInfo: {
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
    readonly startCursor: string | null;
    readonly endCursor: string | null;
  };
  /** Every match, not only this page's. */
  readonly totalCount: number;
}

type Row = Record<string, unknown>;

/** Either direction. Reads one extra row to know if more exist. `alias` has to select its `id` and `column`. */
export async function keysetPage(
  statement: TableQuery<Row>,
  alias: string,
  column: string,
  request: KeysetRequest,
): Promise<KeysetPage<Row>> {
  const backwards = request.after === null && request.before !== null;
  const ascending = (request.direction === 'asc') !== backwards;
  const raw = request.after ?? request.before;
  const decoded = raw ? decodeCursor(raw) : null;
  const isDate = column.endsWith('_at');
  const value = decoded?.sortValue && (isDate ? new Date(decoded.sortValue) : decoded.sortValue);
  // A cursor made for another ordering is a stale link: start from the top.
  const position =
    decoded && value && !(value instanceof Date && Number.isNaN(value.getTime()))
      ? { value, id: decoded.id }
      : null;

  // Before the position narrows it: the total is of the list, not of what is left.
  const totalCount = await statement.count();
  if (position) {
    const beyond = ascending ? '>' : '<';
    statement.whereCondition(
      or(
        compare(col(`${alias}.${column}`), beyond, position.value),
        and(
          compare(col(`${alias}.${column}`), '=', position.value),
          compare(col(`${alias}.id`), beyond, position.id),
        ),
      ),
    );
  }

  const direction = ascending ? 'ASC' : 'DESC';
  const found = await statement
    .orderBy(`${alias}.${column}`, direction)
    .orderBy(`${alias}.id`, direction)
    .limit(request.limit + 1)
    .get();

  const more = found.length > request.limit;
  const nodes = found.slice(0, request.limit);
  if (backwards) nodes.reverse();

  const cursor = (row: Row | undefined): string | null =>
    row ? encodeCursor({ sortValue: serializeSortValue(row[column]), id: String(row.id) }) : null;

  return {
    nodes,
    totalCount,
    pageInfo: {
      hasNextPage: backwards ? position !== null : more,
      hasPreviousPage: backwards ? more : position !== null,
      startCursor: cursor(nodes[0]),
      endCursor: cursor(nodes[nodes.length - 1]),
    },
  };
}
