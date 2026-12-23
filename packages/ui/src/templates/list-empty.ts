/**
 * UI · templates/list-empty.ts
 * Whether an empty list is empty because the store has none, or because the
 * merchant narrowed it.
 *
 * Those are different answers (§3.3.1). "No products yet" to a shop with none
 * is the truth. The same sentence after a status filter is a lie, and "No
 * products found / try changing the filters" to a shop that has never added a
 * product sends somebody looking for a filter they did not set.
 *
 * `ListScreen` used the search-empty copy for every empty list. Callers that
 * remembered to pass their own `emptyState` — `EntityList`, the orders list —
 * already distinguished the two. The products list does not, so a store with
 * no products read the search sentence.
 *
 * A saved view with a query counts as narrowed even when the URL has not yet
 * copied that query into `filters`: the products page applies `status:active`
 * for `savedViewId=active` on the server, and an empty Active tab is not an
 * empty catalogue.
 *
 * Its own module with no React, so the distinction can be tested from plain
 * Node the way `list-sort.ts` is.
 * Layer: ui.
 */

export interface ListEmptyQuery {
  readonly filters: readonly unknown[];
  readonly text: string;
  readonly savedViewId: string | null;
}

export interface ListEmptyView {
  readonly id: string;
  readonly query: string;
}

/**
 * True when the merchant (or a saved view) asked for a subset of the list.
 *
 * Search text counts: a word that matches nothing is a failed search, not an
 * empty store. Whitespace alone does not.
 */
export function listIsNarrowed(
  query: ListEmptyQuery,
  views: readonly ListEmptyView[] = [],
): boolean {
  if (query.filters.length > 0) return true;
  if (query.text.trim() !== '') return true;

  const view = views.find((entry) => entry.id === query.savedViewId);
  return Boolean(view && view.query.trim() !== '');
}
