/**
 * UI · templates/list-sort.ts
 * What a click on a sortable list heading is allowed to mean.
 *
 * The list engine already reads `order` from the URL, writes it back, and
 * resets the cursor when it changes. The products and orders screens already
 * mark columns `sortable`. `ListScreen` never called `setSort`, so the only
 * way to reorder a list was to type `?order=title asc` into the address bar.
 * The flag on the column was a promise the template did not keep.
 *
 * First click on a column sorts ascending. A second click on the same column
 * reverses it. A click on a different column starts that one at ascending,
 * rather than inheriting the previous column's direction — inheriting would
 * make "sort by price" mean "price, high to low" for no reason the merchant
 * can see.
 *
 * Its own module with no React, so the cycle can be tested from plain Node
 * the way `column-visibility.ts` is.
 * Layer: ui.
 */

export type ListSortDirection = 'asc' | 'desc';

export interface ListSort {
  readonly field: string;
  readonly direction: ListSortDirection;
}

/**
 * The sort a heading click should write.
 *
 * `field` is the column id, which is the same name the list API already
 * accepts as a sortable field (`title`, `vendor`, `price`, `placedAt`).
 */
export function nextSort(current: ListSort | null, field: string): ListSort {
  if (current?.field === field && current.direction === 'asc') {
    return { field, direction: 'desc' };
  }
  return { field, direction: 'asc' };
}

/** Which direction this heading is currently sorted, if it is the active one. */
export function sortDirectionFor(
  field: string,
  current: ListSort | null,
): ListSortDirection | null {
  if (current?.field !== field) return null;
  return current.direction;
}

/** The `aria-sort` token a heading in this state must carry. */
export function ariaSortFor(
  field: string,
  current: ListSort | null,
): 'ascending' | 'descending' | 'none' {
  const direction = sortDirectionFor(field, current);
  if (direction === 'asc') return 'ascending';
  if (direction === 'desc') return 'descending';
  return 'none';
}
