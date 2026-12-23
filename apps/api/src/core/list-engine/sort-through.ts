/**
 * Core · list-engine/sort-through.ts
 * A page of records in the order of a value kept in another table.
 *
 * Read in two parts, each along an index: the records that have a value, then
 * the ones that have none, which come last whichever way the values run. In one
 * statement "none last" is a sort of every record, for each page.
 * Layer: core.
 */

import type { Connection } from '@deservefirst/contracts';

import { and, col, compare, isNotNull, isNull, or, type Condition, type TableQuery } from '../query';
import { cursorFor, decodeCursor, type CursorPosition } from './cursor';
import type { QueryExecutor } from './list-engine';
import { conditionsFor, limitOf, listTable, projectionFor, type CompileOptions } from './query-compiler';

export interface SortThrough {
  readonly table: string;
  /** What points at the listed record. The tie between equal values, too. */
  readonly owner: string;
  readonly value: string;
  /** What picks one row for a record, on columns of `THROUGH`. */
  readonly where: readonly Condition[];
  readonly direction: 'asc' | 'desc';
  /** A cursor's text as the column's own kind. */
  readonly read: (text: string) => string | number | Date;
}

/** The other table's name inside the statement. */
export const THROUGH = 'sorted';

type Row = Record<string, unknown>;
const VALUE = 'sorted_value';

export async function listThrough<T extends Row>(
  executor: QueryExecutor,
  options: CompileOptions,
  through: SortThrough,
): Promise<Connection<T>> {
  const { query } = options;
  const cursor = query.cursor ?? query.before;
  const from = cursor ? decodeCursor(cursor) : null;
  const backward = from !== null && !query.cursor;
  const wanted = limitOf(query);

  const read = async (filled: boolean, after: CursorPosition | null, limit: number): Promise<Row[]> => {
    const statement = pageOf(options, through, { filled, after, limit, backward }).toSelect();
    return executor.query<Row>(statement.sql, statement.parameters);
  };

  // One more than a page, to know whether there is another.
  const startsFilled = from === null || from.sortValue !== null;
  const rows = [...(await read(startsFilled, from, wanted + 1))];
  if (rows.length <= wanted && startsFilled !== backward) {
    rows.push(...(await read(!startsFilled, null, wanted + 1 - rows.length)));
  }

  const hasExtra = rows.length > wanted;
  const page = hasExtra ? rows.slice(0, wanted) : rows;
  const nodes = backward ? page.reverse() : page;
  const at = (row: Row | undefined) => (row ? cursorFor(row, VALUE) : null);
  return {
    nodes: nodes.map(({ [VALUE]: _value, ...row }) => row as T),
    pageInfo: {
      hasNextPage: backward || hasExtra,
      hasPreviousPage: backward ? hasExtra : from !== null,
      startCursor: at(nodes[0]),
      endCursor: at(nodes[nodes.length - 1]),
    },
  };
}

function pageOf(
  options: CompileOptions,
  through: SortThrough,
  part: { filled: boolean; after: CursorPosition | null; limit: number; backward: boolean },
): TableQuery {
  const { tableName, storeId } = options;
  const sorted = (name: string) => `${THROUGH}.${name}`;
  const value = sorted(through.value);
  const owner = sorted(through.owner);
  const ascending = (through.direction === 'asc') !== part.backward;
  const beyond = ascending ? '>' : '<';
  const direction = ascending ? 'ASC' : 'DESC';

  // Named after itself, so that a bare column in a condition is the record's.
  const list = listTable(options, tableName)
    .select(...projectionFor(options, 'id'), { expression: col(value), alias: VALUE })
    .join(through.table, compare(col(owner), '=', col(`${tableName}.id`)), THROUGH)
    .where(sorted('store_id'), storeId as unknown as string)
    .limit(part.limit);

  const unsorted = { ...options.query, sort: null, cursor: null, before: null };
  for (const condition of [...through.where, ...conditionsFor({ ...options, query: unsorted }).conditions]) {
    list.whereCondition(condition);
  }
  list.whereCondition(part.filled ? isNotNull(col(value)) : isNull(col(value)));

  if (part.after) {
    const tie = compare(col(owner), beyond, part.after.id);
    if (!part.filled) list.whereCondition(tie);
    else {
      const from = through.read(part.after.sortValue ?? '');
      list.whereCondition(or(compare(col(value), beyond, from), and(compare(col(value), '=', from), tie)));
    }
  }
  if (part.filled) list.orderBy(value, direction);
  return list.orderBy(owner, direction);
}
