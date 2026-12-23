/**
 * UI · templates/column-visibility.ts
 * Which list columns a `selectedColumns` token is allowed to mean (**B82-035**).
 *
 * The URL contract already treats an omitted `selectedColumns` as the default
 * view: every column, and a clean address bar. That is the right default, and
 * it is also why "none" used to be unrepresentable — hiding the last visible
 * column wrote an empty list, the serializer dropped the param, and the next
 * read restored every column. A merchant who turned the last column off got
 * every column back, with nothing in the URL to say why.
 *
 * Empty still means the default. None is a reserved token that is not a column
 * id, so it survives `serializeListQuery` (which omits only a zero-length list)
 * and cannot be mistaken for a field the merchant named. The token is `-`:
 * declared column ids in this product are identifiers (`title`, `status`,
 * `locationCount`), never a hyphen on its own.
 *
 * Its own module with no React, so the token can be tested from plain Node
 * the way `row-name.ts` is.
 * Layer: ui.
 */

/**
 * The `selectedColumns` value that means "no columns".
 *
 * Not copy, and not a column. A sentinel that a translator could rewrite would
 * be B20-005 again; a sentinel that could be a field name would hide a real
 * column the day somebody declared it.
 */
export const NO_LIST_COLUMNS = '-';

export function isDefaultColumnSelection(selected: readonly string[]): boolean {
  return selected.length === 0;
}

export function isNoColumnSelection(selected: readonly string[]): boolean {
  return selected.length === 1 && selected[0] === NO_LIST_COLUMNS;
}

/**
 * Whether one column is on screen for this token.
 *
 * Default (empty) shows every column. The none-token shows none. Any other
 * list is a whitelist of ids.
 */
export function columnIsVisible(id: string, selected: readonly string[]): boolean {
  if (isDefaultColumnSelection(selected)) return true;
  if (isNoColumnSelection(selected)) return false;
  return selected.includes(id);
}

/** The columns `ListScreen` should draw, in declaration order. */
export function visibleColumns<T extends { readonly id: string }>(
  columns: readonly T[],
  selected: readonly string[],
): readonly T[] {
  if (isDefaultColumnSelection(selected)) return columns;
  if (isNoColumnSelection(selected)) return [];
  return columns.filter((column) => selected.includes(column.id));
}

/**
 * The token to write back after a toggle.
 *
 * All ids collapse to the default empty list, so a full set keeps a clean URL.
 * Zero ids become the none-token, so hiding the last column stays hidden.
 * Anything in between is the ids themselves, in declaration order.
 */
export function columnSelectionToken(
  visibleIds: readonly string[],
  allIds: readonly string[],
): readonly string[] {
  const ordered = allIds.filter((id) => visibleIds.includes(id));
  if (ordered.length === 0) return [NO_LIST_COLUMNS];
  if (ordered.length === allIds.length && allIds.length > 0) return [];
  return ordered;
}

/**
 * Show or hide one column, returning the token the URL should carry.
 *
 * Expanding the default empty list to the full id set happens HERE, before a
 * hide, which is what the old picker did. The difference is the last hide:
 * that used to emit `[]` and bounce back to every column.
 */
export function toggleColumn(
  id: string,
  selected: readonly string[],
  allIds: readonly string[],
): readonly string[] {
  const currently = allIds.filter((columnId) => columnIsVisible(columnId, selected));
  const next = currently.includes(id)
    ? currently.filter((columnId) => columnId !== id)
    : [...currently, id];
  return columnSelectionToken(next, allIds);
}
