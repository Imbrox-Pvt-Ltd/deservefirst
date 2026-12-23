/**
 * Core · list-engine/list-engine.ts
 * Turns a compiled query into a Relay-style connection. The one place that knows
 * how a page becomes a cursor, so every ListScreen on the platform paginates
 * identically (§12.6, §13.6).
 * Layer: core.
 */

import type { Connection, ListQuery, ResourceDefinition, StoreId } from '@deservefirst/contracts';

import { requireStoreContext } from '../tenant-context/request-context.store';
import { cursorFor } from './cursor';
import type { Condition } from '../query';
import { type SqlDialect, postgresDialect } from './dialect';
import { compileCountQuery, compileListQuery } from './query-compiler';
import { listEmptyLast, listThrough, type SortThrough } from './sort-through';

export interface QueryExecutor {
  query<T = Record<string, unknown>>(sql: string, parameters: readonly unknown[]): Promise<T[]>;
}

export interface ListRequest {
  readonly resource: ResourceDefinition;
  readonly tableName: string;
  readonly query: ListQuery;
  readonly includeDeleted?: boolean;
  /** Counting is opt-in: on a large table it can cost more than the page. */
  readonly withTotalCount?: boolean;
  /** Defaults to Postgres, the platform's target database (ADR 0001 D7). */
  readonly dialect?: SqlDialect;
  /**
   * Conditions a filter token cannot say, from the entity's own repository —
   * "has this tag" is a question about another table. They narrow the page AND
   * the count, and never replace the tenant predicate.
   */
  readonly conditions?: readonly Condition[];
  /** Sorted by a value kept in another table, in place of `query.sort`. */
  readonly through?: SortThrough;
  /** Among these records alone, for whoever has found the few that can match. */
  readonly ids?: readonly string[];
  /**
   * More conditions, written twice. A page is read record by record until it is
   * full, and asks each one; a count reads them all, and is quicker by sets.
   */
  readonly matching?: { readonly each: readonly Condition[]; readonly all: readonly Condition[] };
  /** How many match in all, when that is known without counting. */
  readonly total?: number;
}

/** What a repository's own list adds to the query and the conditions. */
export type ListExtras = Pick<ListRequest, 'through' | 'ids' | 'matching' | 'total'>;

/** A question a declaration cannot answer, turned into conditions by the module that can. */
export type ListRefinement = Pick<ListRequest, 'query' | 'conditions'> & ListExtras;

export class ListEngine {
  constructor(private readonly executor: QueryExecutor) {}

  async list<T extends Record<string, unknown>>(request: ListRequest): Promise<Connection<T>> {
    // The store comes from the ambient context, never from the caller — an
    // argument can be forged by a controller bug; the context cannot.
    const context = requireStoreContext(`list:${request.resource.entity}`);
    return this.listForStore(context.storeId, request);
  }

  /** Explicit-store variant for workers, which run outside a request. */
  async listForStore<T extends Record<string, unknown>>(
    storeId: StoreId,
    request: ListRequest,
  ): Promise<Connection<T>> {
    const options = {
      resource: request.resource,
      tableName: request.tableName,
      storeId,
      query: request.query,
      includeDeleted: request.includeDeleted ?? false,
      dialect: request.dialect ?? postgresDialect,
      conditions: [...(request.conditions ?? []), ...(request.matching?.each ?? [])],
      ids: request.ids,
    };

    const counted = { ...options, conditions: [...(request.conditions ?? []), ...(request.matching?.all ?? [])] };
    const total = async () => ({ totalCount: request.total ?? (await this.count(counted)) });
    const wantsTotal = request.withTotalCount || request.query.withTotalCount;
    const sorted = request.query.sort?.field;
    if (request.through || request.resource.fields.some((field) => field.name === sorted && field.sortable && field.emptyLast)) {
      const [page, count] = await Promise.all([
        request.through
          ? listThrough<T>(this.executor, options, request.through)
          : listEmptyLast<T>(this.executor, options),
        wantsTotal ? total() : null,
      ]);
      return { ...page, ...count };
    }

    const compiled = compileListQuery(options);
    const rows = await this.executor.query<T>(compiled.sql, compiled.parameters);

    // We asked for one more row than the page size; its presence is how we know
    // there is another page without a second round trip.
    const hasExtra = rows.length === compiled.limit;
    const page = hasExtra ? rows.slice(0, -1) : rows;
    // Going back, they came nearest first. A list always reads the same way.
    const backward = compiled.paging === 'backward';
    const nodes = backward ? [...page].reverse() : page;

    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    /**
     * The COLUMN, not the field name.
     *
     * A row from the driver is keyed by column — `created_at` — and this used
     * to read `compiled.sort.field`, which is `createdAt`. That is `undefined`
     * on every row, serialises to an empty string, and produces a cursor whose
     * sort value is empty. `created_at > ''` is true for every row, so page two
     * was page one, on every list screen on the platform, in both directions.
     */
    const sortField = compiled.sortColumn;

    // The first page, when there is no other, has already been counted.
    const isWhole = compiled.paging === null && !hasExtra;
    const totalCount =
      wantsTotal ? (isWhole ? nodes.length : (await total()).totalCount) : undefined;

    return {
      nodes,
      pageInfo: {
        // The extra row is the only evidence of more in the direction we went.
        // The other way is where the cursor came from.
        hasNextPage: backward || hasExtra,
        hasPreviousPage: backward ? hasExtra : compiled.paging === 'forward',
        startCursor: first ? cursorFor(first, sortField) : null,
        endCursor: last ? cursorFor(last, sortField) : null,
      },
      ...(totalCount === undefined ? {} : { totalCount }),
    };
  }

  private async count(options: Parameters<typeof compileCountQuery>[0]): Promise<number> {
    // Of the whole list. A cursor would leave out what is before this page.
    const counted = compileCountQuery({ ...options, query: { ...options.query, sort: null, cursor: null, before: null } });
    const rows = await this.executor.query<{ total: number }>(counted.sql, counted.parameters);
    // MySQL answers with a number, Postgres with the digits of one.
    return Number(rows[0]?.total ?? 0);
  }
}
