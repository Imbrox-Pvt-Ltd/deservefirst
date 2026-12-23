/**
 * Core · list-engine/sort-through.ts
 * Pages in an order where the records without a value come last, also when the
 * value is kept in another table.
 *
 * Read in two parts, each along an index: the records that have a value, then
 * the ones that have none. In one statement "none last" is a sort of every
 * record, for each page.
 *
 * Through another table, the page is first found there and its records are read
 * afterwards. Each record is looked at by a subquery of its own, which keeps
 * both engines to the order of the index: given a join they gather all that
 * match and sort them, which takes seconds in a list of a hundred thousand.
 * Layer: core.
 */

import type { Connection } from '@deservefirst/contracts';

import { and, coalesce, col, compare, inList, isNotNull, isNull, or, scalar, type Condition, type TableQuery } from '../query';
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
interface Part {
  readonly filled: boolean;
  readonly after: CursorPosition | null;
  readonly limit: number;
  /** Which way the rows are read, not which way the list runs. */
  readonly ascending: boolean;
}

/** Among these records alone, when whoever asks knows them already. */
const among = (column: string, ids: readonly string[] | undefined): Condition[] =>
  ids ? [inList(col(column), [...ids])] : [];

export async function listThrough<T extends Row>(
  executor: QueryExecutor,
  options: CompileOptions,
  through: SortThrough,
): Promise<Connection<T>> {
  const sorted = (name: string) => `${THROUGH}.${name}`;
  const record = `${options.tableName}.id`;
  const found = await inParts<Row>(executor, options, through.direction, 'sorted_value', (part) => {
    const statement = listTable(options, { table: through.table, alias: THROUGH })
      .select(
        { expression: col(sorted(through.owner)), alias: 'id' },
        { expression: col(sorted(through.value)), alias: 'sorted_value' },
      )
      .where(sorted('store_id'), options.storeId as unknown as string);
    for (const condition of [...through.where, ...among(sorted(through.owner), options.ids)]) statement.whereCondition(condition);

    const its = listTable(options)
      .select(record)
      .whereCondition(compare(col(record), '=', col(sorted(through.owner))))
      .limit(1);
    for (const condition of recordConditions({ ...options, ids: undefined })) its.whereCondition(condition);
    return inOrder(statement.whereCondition(isNotNull(scalar(its))), part, sorted(through.value), sorted(through.owner), through.read, options.ids !== undefined);
  });
  if (found.nodes.length === 0) return { ...found, nodes: [] };

  const ids = found.nodes.map((row) => String(row.id));
  const { sql, parameters } = listTable(options)
    .select(...projectionFor(options, 'id'))
    .where('store_id', options.storeId as unknown as string)
    .whereIn('id', ids)
    .toSelect();
  const records = new Map((await executor.query<T>(sql, parameters)).map((row) => [String(row.id), row]));
  return { ...found, nodes: ids.map((id) => records.get(id)).filter((row) => row !== undefined) };
}

/** The same order by a column of the record itself. */
export function listEmptyLast<T extends Row>(executor: QueryExecutor, options: CompileOptions): Promise<Connection<T>> {
  const { sort, sortColumn } = conditionsFor(options);
  return inParts<T>(executor, options, sort.direction, sortColumn, (part) => {
    const statement = listTable(options).select(...projectionFor(options, sortColumn));
    for (const condition of recordConditions(options)) statement.whereCondition(condition);
    return inOrder(statement, part, sortColumn, 'id', (text) => text, options.ids !== undefined);
  });
}

/** What a record has to be, wherever in the list it stands. */
const recordConditions = (options: CompileOptions): readonly Condition[] =>
  conditionsFor({ ...options, query: { ...options.query, sort: null, cursor: null, before: null } }).conditions;

async function inParts<T extends Row>(
  executor: QueryExecutor,
  { query }: CompileOptions,
  order: 'asc' | 'desc',
  valueColumn: string,
  statementFor: (part: Part) => TableQuery,
): Promise<Connection<T>> {
  const cursor = query.cursor ?? query.before;
  const from = cursor ? decodeCursor(cursor) : null;
  const backward = from !== null && !query.cursor;
  const ascending = (order === 'asc') !== backward;
  const wanted = limitOf(query);

  const read = async (filled: boolean, after: CursorPosition | null, limit: number): Promise<T[]> => {
    const { sql, parameters } = statementFor({ filled, after, limit, ascending }).toSelect();
    return executor.query<T>(sql, parameters);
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
  const at = (row: T | undefined) => (row ? cursorFor(row, valueColumn) : null);
  return {
    nodes,
    pageInfo: {
      hasNextPage: backward || hasExtra,
      hasPreviousPage: backward ? hasExtra : from !== null,
      startCursor: at(nodes[0]),
      endCursor: at(nodes[nodes.length - 1]),
    },
  };
}

function inOrder(
  statement: TableQuery,
  { filled, after, limit, ascending }: Part,
  value: string,
  id: string,
  read: SortThrough['read'],
  few: boolean,
): TableQuery {
  const beyond = ascending ? '>' : '<';
  const direction = ascending ? 'ASC' : 'DESC';
  statement.whereCondition(filled ? isNotNull(col(value)) : isNull(col(value)));
  if (after) {
    const tie = compare(col(id), beyond, after.id);
    if (!filled) statement.whereCondition(tie);
    else {
      const from = read(after.sortValue ?? '');
      statement.whereCondition(or(compare(col(value), beyond, from), and(compare(col(value), '=', from), tie)));
    }
  }
  if (few) {
    // As values and not as columns: along the index of an order, MySQL would
    // pass every other record to come to these.
    if (filled) statement.orderByExpression(coalesce(col(value), col(value)), direction);
    return statement.orderByExpression(coalesce(col(id), col(id)), direction).limit(limit);
  }
  if (filled) statement.orderBy(value, direction);
  return statement.orderBy(id, direction).limit(limit);
}
