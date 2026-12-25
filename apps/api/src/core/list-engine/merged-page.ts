/**
 * Core · list-engine/merged-page.ts
 * One newest-first list out of several tables, a page at a time.
 *
 * Each source reads its own rows in the window it is given. Rows of the same
 * moment are ordered by their source and then by id, so nothing is shown twice
 * or lost between two pages.
 * Layer: core.
 */

import { and, col, compare, or, type TableQuery } from '../query';
import { decodeCursor, encodeCursor } from './cursor';
import type { KeysetPage } from './keyset-page';

export interface MergeWindow {
  /** Towards the newer rows, for the page before this one. */
  readonly ascending: boolean;
  readonly limit: number;
  /** Where to go on. `ties`: the rows of that same moment, which this source shows all of, none of, or from an id. */
  readonly from: { readonly at: Date; readonly ties: 'all' | 'none' | { readonly id: string } } | null;
}

export interface MergedRow {
  readonly id: string;
  readonly at: Date;
}

export interface MergeSource<T extends MergedRow> {
  readonly name: string;
  read(window: MergeWindow): Promise<readonly T[]>;
}

/** Narrows, orders and cuts one source's statement to the window. */
export function inWindow(
  statement: TableQuery<Record<string, unknown>>,
  time: string,
  id: string,
  { ascending, limit, from }: MergeWindow,
): TableQuery<Record<string, unknown>> {
  const beyond = ascending ? '>' : '<';
  if (from) {
    const further = compare(col(time), beyond, from.at);
    const sameMoment = compare(col(time), '=', from.at);
    if (from.ties === 'none') statement.whereCondition(further);
    else if (from.ties === 'all') statement.whereCondition(or(further, sameMoment));
    else statement.whereCondition(or(further, and(sameMoment, compare(col(id), beyond, from.ties.id))));
  }
  const direction = ascending ? 'ASC' : 'DESC';
  return statement.orderBy(time, direction).orderBy(id, direction).limit(limit);
}

export async function mergedPage<T extends MergedRow>(
  sources: readonly MergeSource<T>[],
  request: { readonly after: string | null; readonly before: string | null; readonly limit: number },
): Promise<Omit<KeysetPage<T>, 'totalCount'>> {
  const ascending = request.after === null && request.before !== null;
  const raw = request.after ?? request.before;
  const decoded = raw ? decodeCursor(raw) : null;
  const at = decoded?.sortValue ? new Date(decoded.sortValue) : null;
  const cut = decoded?.id.indexOf(':') ?? -1;
  const position = decoded && at && !Number.isNaN(at.getTime()) && cut > 0
    ? { at, source: decoded.id.slice(0, cut), id: decoded.id.slice(cut + 1) }
    : null;

  const found = (await Promise.all(sources.map(async (source) => {
    const ties = position === null || source.name === position.source
      ? { id: position?.id ?? '' }
      : (source.name < position.source) === !ascending ? 'all' as const : 'none' as const;
    const rows = await source.read({
      ascending, limit: request.limit + 1, from: position ? { at: position.at, ties } : null,
    });
    return rows.map((row) => ({ row, source: source.name }));
  }))).flat();

  type Found = (typeof found)[number];
  const order = (one: Found, other: Found): number =>
    one.row.at.getTime() - other.row.at.getTime() ||
    (one.source < other.source ? -1 : one.source > other.source ? 1 : 0) ||
    (one.row.id < other.row.id ? -1 : 1);
  found.sort((one, other) => (ascending ? order(one, other) : order(other, one)));

  const more = found.length > request.limit;
  const kept = found.slice(0, request.limit);
  if (ascending) kept.reverse();
  const cursor = (entry: Found | undefined): string | null =>
    entry ? encodeCursor({ sortValue: entry.row.at.toISOString(), id: `${entry.source}:${entry.row.id}` }) : null;

  return {
    nodes: kept.map((entry) => entry.row),
    pageInfo: {
      hasNextPage: ascending ? position !== null : more,
      hasPreviousPage: ascending ? more : position !== null,
      startCursor: cursor(kept[0]),
      endCursor: cursor(kept[kept.length - 1]),
    },
  };
}
