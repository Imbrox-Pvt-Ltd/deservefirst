/**
 * Core · list-engine/query-compiler.ts
 * Compiles a ListQuery (the URL state) into parameterised, tenant-scoped SQL
 * (§12.6), through the Query Adapter (ADR 0007 / §4.10).
 *
 * Implemented once here and inherited by every entity that declares its
 * filterable and sortable fields — which is how "the same filters and search
 * everywhere" happens without rebuilding it per module.
 *
 * This file used to build the SQL by hand. It no longer does, and the switch
 * was proven rather than asserted: both implementations were run against the
 * real database over fourteen query shapes — filters, negation, case-insensitive
 * equality in both letter cases, free text, every sort direction, column
 * projection, a limit and a cursor page — and returned identical rows and
 * identical counts. The text differs (the adapter parenthesises, binds the
 * limit, and writes the cursor expanded); nothing an EntityList can observe
 * does.
 *
 * Two things the old compiler did that this one cannot:
 *
 * **String surgery for the count.** `compileCountQuery` used to build the list
 * SQL and then slice out the text between `WHERE` and `ORDER BY`. That works
 * until the shape changes — and then it silently counts the wrong thing, or
 * throws somewhere far from the edit. Here the conditions are values, so the
 * count is the same conditions without the ordering.
 *
 * **A row-value cursor.** `(sort, id) > (?, ?)` is compact and correct on both
 * engines today, but it is one of the shapes that differs across databases, and
 * the adapter's job is to stop this file caring. The expanded form —
 * `sort > ? OR (sort = ? AND id > ?)` — means exactly the same thing and is the
 * form the adapter's own graph read already uses.
 *
 * The store predicate is added EXPLICITLY here rather than injected, and that
 * is deliberate: `ListEngine.listForStore` exists for workers that run outside
 * a request, where there is no ambient context to inject from. Passing it is
 * what lets a job page through a store's rows at all.
 * Layer: core.
 */

import {
  type FilterToken,
  type ListQuery,
  MAX_PAGE_SIZE,
  type ResourceDefinition,
  type SortSpec,
  type StoreId,
} from '@deservefirst/contracts';

import {
  Query,
  and,
  ciEquals,
  col,
  compare,
  contains,
  isNotNull,
  isNull,
  or,
  type Condition,
  inList,
} from '../query';
import type { QueryRunner } from '../query/builder';

import { comparableColumnFor, physicalColumnsFor, snakeCase } from '../entity-toolkit/column-mapping';
import { decodeCursor } from './cursor';
import { type SqlDialect, postgresDialect } from './dialect';
export interface CompiledQuery {
  readonly sql: string;
  readonly parameters: readonly unknown[];
  /** One more than the page size, so the caller can detect a next page. */
  readonly limit: number;
  readonly sort: SortSpec;
  /**
   * The physical column the sort ran on.
   *
   * Carried because a cursor is built from a ROW, and a row from the driver is
   * keyed by column — `created_at`, not `createdAt`. Reading the field name off
   * it returns `undefined`, which serialises to an empty string, and a cursor
   * whose sort value is empty selects the whole table again: every list screen's
   * second page was the first page, forever. See B29-002.
   */
  readonly sortColumn: string;
  readonly selectedColumns: readonly string[];
  /**
   * Which way the cursor pages; null on a first page.
   *
   * `backward` rows arrive nearest-the-cursor first, so whoever runs this has
   * to turn them round. A cursor nobody can read pages nowhere, and is null.
   */
  readonly paging: 'forward' | 'backward' | null;
}

export class UnknownFilterFieldError extends Error {
  constructor(
    readonly field: string,
    readonly entity: string,
  ) {
    super(
      `"${field}" is not a filterable field on ${entity}. Declare it filterable in the resource definition ` +
        'rather than filtering on an undeclared column.',
    );
    this.name = 'UnknownFilterFieldError';
  }
}

export class UnknownSortFieldError extends Error {
  constructor(
    readonly field: string,
    readonly entity: string,
  ) {
    super(`"${field}" is not a sortable field on ${entity}.`);
    this.name = 'UnknownSortFieldError';
  }
}

export interface CompileOptions {
  readonly resource: ResourceDefinition;
  readonly tableName: string;
  readonly storeId: StoreId;
  readonly query: ListQuery;
  /** Excluded unless asked for — soft-deleted rows are invisible by default. */
  readonly includeDeleted?: boolean;
  /** Defaults to Postgres, the platform's target database (ADR 0001 D7). */
  readonly dialect?: SqlDialect;
  /** Extra conditions from the entity's repository; see `ListRequest`. */
  readonly conditions?: readonly Condition[];
  /** Among these records alone; see `ListRequest`. */
  readonly ids?: readonly string[] | undefined;
}


const OPERATORS: Record<FilterToken['operator'], '=' | '>' | '<' | '>=' | '<=' | '<>'> = {
  ':': '=',
  ':>': '>',
  ':<': '<',
  ':>=': '>=',
  ':<=': '<=',
  ':!': '<>',
};

/**
 * Identifiers come from the resource definition, never from user input, but the
 * shape is still checked — defence in depth costs one regex, and the adapter
 * quotes what it is given rather than judging it.
 */
function safeIdentifier(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`Refusing to build SQL with unsafe identifier "${name}"`);
  }
  return name;
}

function columnFor(resource: ResourceDefinition, fieldName: string): string {
  const field = resource.fields.find((candidate) => candidate.name === fieldName);
  return safeIdentifier(field ? comparableColumnFor(field) : snakeCase(fieldName));
}

/**
 * A runner that never runs.
 *
 * The compiler's job is to produce `{ sql, parameters }` for `ListEngine` to
 * execute against the executor it already holds. Building the statement needs a
 * `TableQuery`, and a `TableQuery` needs a runner — so this one exists to be
 * refused if anybody ever calls it, rather than to quietly open a second path
 * to the database.
 */
const COMPILE_ONLY: QueryRunner = {
  query: () => {
    throw new Error('The list compiler builds statements; ListEngine runs them.');
  },
};

export function conditionsFor(options: CompileOptions): {
  readonly conditions: Condition[];
  readonly sort: SortSpec;
  readonly sortColumn: string;
  readonly emptyLast: boolean;
  readonly paging: CompiledQuery['paging'];
} {
  const { resource, query } = options;
  const conditions: Condition[] = [];

  // 1. Tenant scope. First predicate, always present, never conditional.
  conditions.push(compare(col('store_id'), '=', options.storeId as unknown as string));

  // 2. Soft delete.
  if (!options.includeDeleted) conditions.push(compare(col('deleted_at'), '=', null));

  // 3. Filter tokens, validated against the declared filterable fields.
  const filterable = new Map(
    resource.fields.filter((field) => field.filterable).map((field) => [field.name, field]),
  );
  for (const filter of query.filters) {
    const field = filterable.get(filter.field);
    if (!field) throw new UnknownFilterFieldError(filter.field, resource.entity);

    const column = columnFor(resource, field.name);
    const isText = field.type === 'string' || field.type === 'text' || field.type === 'handle';

    if (isText && filter.operator === ':') {
      // Equality on text is case-insensitive; users do not think in case.
      conditions.push(ciEquals(column, filter.value));
    } else {
      conditions.push(
        compare(
          col(column),
          OPERATORS[filter.operator],
          (isText ? filter.value : coerce(field.type, filter.value)) as never,
        ),
      );
    }
  }

  if (options.ids) conditions.push(inList(col('id'), [...options.ids]));
  conditions.push(...(options.conditions ?? []));

  // 4. Free-text search across the declared searchable fields.
  const searchable = resource.fields.filter((field) => field.searchable);
  if (query.text && searchable.length > 0) {
    conditions.push(
      or(...searchable.map((field) => contains(columnFor(resource, field.name), query.text as string))),
    );
  }

  // 5. Sort — always total: the requested field plus id, so a cursor cannot
  //    loop or skip when values collide.
  const sortable = new Set(
    resource.fields.filter((field) => field.sortable).map((field) => field.name),
  );
  const sort: SortSpec = query.sort ?? { field: 'createdAt', direction: 'desc' };
  if (sort.field !== 'createdAt' && !sortable.has(sort.field)) {
    throw new UnknownSortFieldError(sort.field, resource.entity);
  }
  const sortColumn = columnFor(resource, sort.field);
  const emptyLast =
    resource.fields.find((field) => field.name === sort.field)?.emptyLast === true;

  // 6. Cursor, as keyset rather than offset.
  const cursorValue = query.cursor ?? query.before;
  let paging: CompiledQuery['paging'] = null;
  if (cursorValue) {
    const position = decodeCursor(cursorValue);
    if (position) {
      const ascending = sort.direction === 'asc';
      const goingForward = Boolean(query.cursor);
      paging = goingForward ? 'forward' : 'backward';
      const beyond = goingForward === ascending ? '>' : '<';

      const column = col(sortColumn);
      const tie = compare(col('id'), beyond, position.id);

      if (emptyLast && position.sortValue === null) {
        // Among the rows with no value, which are last: only the id is left to
        // compare, and every row that has a value is behind.
        const among = and(isNull(column), tie);
        conditions.push(goingForward ? among : or(isNotNull(column), among));
      } else {
        /**
         * `sort > x OR (sort = x AND id > y)` — the row-value comparison
         * written out. Identical meaning, and it does not depend on a syntax
         * the two engines spell differently.
         */
        const value = (position.sortValue ?? '') as never;
        conditions.push(
          or(
            compare(column, beyond, value),
            and(compare(column, '=', value), tie),
            ...(emptyLast && goingForward ? [isNull(column)] : []),
          ),
        );
      }
    }
  }

  return { conditions, sort, sortColumn, emptyLast, paging };
}

export const limitOf = (query: ListQuery): number => Math.min(query.limit, MAX_PAGE_SIZE);

/** The listed table, for a statement that is built here and run elsewhere. */
export const listTable = (options: CompileOptions, { table = options.tableName, alias }: { table?: string; alias?: string } = {}) =>
  new Query(COMPILE_ONLY, options.dialect ?? postgresDialect, { storeScopedTables: [] }).table(
    safeIdentifier(table),
    { scope: 'none', ...(alias ? { alias } : {}) },
  );

/** The columns a page projects, in the order the old compiler chose them. */
export function projectionFor(options: CompileOptions, sortColumn: string): string[] {
  const { resource, query } = options;
  const byName = new Map(resource.fields.map((field) => [field.name, field]));
  const requested = query.columns.filter((name) => byName.has(name));
  const projectedFields =
    requested.length > 0 ? requested : resource.fields.map((field) => field.name);

  const projected = projectedFields.flatMap((name) => {
    const field = byName.get(name);
    return field ? physicalColumnsFor(field) : [snakeCase(name)];
  });

  // id and version always ship: id builds the cursor, and version is what a
  // client sends back to prove its write is not stale.
  return [...new Set(['id', 'version', sortColumn, ...projected.map(safeIdentifier)])];
}

export function compileListQuery(options: CompileOptions): CompiledQuery {
  const dialect = options.dialect ?? postgresDialect;
  const { conditions, sort, sortColumn, emptyLast, paging } = conditionsFor(options);
  const columns = projectionFor(options, sortColumn);
  const limit = limitOf(options.query) + 1;
  /**
   * Going back, the whole order is reversed. The page before a row is the rows
   * NEAREST to it, and a limit on the list's own order keeps the farthest: it
   * answered page one to everybody who pressed Previous.
   */
  const backward = paging === 'backward';
  const direction = (sort.direction === 'asc') !== backward ? 'ASC' : 'DESC';

  const builder = new Query(COMPILE_ONLY, dialect, { storeScopedTables: [] })
    .table(safeIdentifier(options.tableName), { scope: 'none' })
    .select(...columns);
  // False sorts before true on both engines, whichever way the values run.
  if (emptyLast) builder.orderByExpression(isNull(col(sortColumn)), backward ? 'DESC' : 'ASC');
  builder.orderBy(sortColumn, direction).orderBy('id', direction).limit(limit);

  for (const condition of conditions) builder.whereCondition(condition);

  const statement = builder.toSelect();
  return {
    sql: statement.sql,
    parameters: statement.parameters,
    limit,
    sort,
    sortColumn,
    selectedColumns: columns,
    paging,
  };
}

/**
 * Counting is a separate, optional query: it is materially more expensive than
 * the page itself on large tables, so callers opt in rather than pay by default.
 *
 * The conditions are rebuilt rather than sliced out of the list SQL. The old
 * version searched the compiled text for `WHERE` and `ORDER BY` and took what
 * was between them — which is correct only for as long as nothing about the
 * statement's shape changes.
 */
export function compileCountQuery(options: CompileOptions): {
  sql: string;
  parameters: readonly unknown[];
} {
  const dialect = options.dialect ?? postgresDialect;
  const { conditions } = conditionsFor(options);

  const builder = new Query(COMPILE_ONLY, dialect, { storeScopedTables: [] }).table(
    safeIdentifier(options.tableName),
    { scope: 'none' },
  );
  for (const condition of conditions) builder.whereCondition(condition);

  return builder.toCount('total');
}

function coerce(type: string, value: string): unknown {
  switch (type) {
    case 'integer':
      return Number.parseInt(value, 10);
    case 'decimal':
      return Number.parseFloat(value);
    case 'boolean':
      return value === 'true' || value === '1';
    case 'date':
    case 'datetime':
      return new Date(value);
    default:
      return value;
  }
}
