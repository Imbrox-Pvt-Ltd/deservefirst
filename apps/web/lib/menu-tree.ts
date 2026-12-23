/**
 * Web · lib/menu-tree.ts
 * Moving menu items around a tree three levels deep.
 *
 * A tree is hard to drag in and a list is not, so the editor works on the list:
 * every item in reading order with its depth. A move takes an item together
 * with everything under it, and is refused rather than bent when it would nest
 * too deep.
 * Layer: web/lib (pure).
 */

import type { MenuItemDto } from './types';

export const MENU_MAX_DEPTH = 3;

export interface MenuRow {
  readonly item: MenuItemDto;
  readonly depth: number;
}

export type MenuStep = 'up' | 'down' | 'in' | 'out';

export function toRows(items: readonly MenuItemDto[], depth = 1): MenuRow[] {
  return items.flatMap((item) => [{ item, depth }, ...toRows(item.children, depth + 1)]);
}

export function toTree(rows: readonly MenuRow[]): MenuItemDto[] {
  const build = (from: number, to: number): MenuItemDto[] => {
    const level: MenuItemDto[] = [];
    let at = from;
    while (at < to) {
      const end = blockEnd(rows, at);
      level.push({ ...rows[at]!.item, children: build(at + 1, end) });
      at = end;
    }
    return level;
  };
  return build(0, rows.length);
}

/** The index just past an item and everything beneath it. */
export function blockEnd(rows: readonly MenuRow[], at: number): number {
  let end = at + 1;
  while (end < rows.length && rows[end]!.depth > rows[at]!.depth) end += 1;
  return end;
}

export const within = (index: number, from: number, end: number): boolean =>
  index >= from && index < end;

/**
 * Where a drop would land. `to` counts rows with the dragged ones taken out.
 * The wanted depth is moved to the nearest one that keeps the tree whole; null
 * when there is none.
 */
export function landing(
  rows: readonly MenuRow[],
  from: number,
  to: number,
  wantedDepth: number,
): { readonly to: number; readonly depth: number } | null {
  const end = blockEnd(rows, from);
  const block = rows.slice(from, end);
  const rest = [...rows.slice(0, from), ...rows.slice(end)];
  const height = Math.max(...block.map((row) => row.depth)) - block[0]!.depth;
  const above = rest[to - 1];
  const below = rest[to];
  const deepest = Math.min(above ? above.depth + 1 : 1, MENU_MAX_DEPTH - height);
  const shallowest = below?.depth ?? 1;
  if (shallowest > deepest) return null;
  return { to, depth: Math.min(Math.max(wantedDepth, shallowest), deepest) };
}

export function moveRow(
  rows: readonly MenuRow[],
  from: number,
  to: number,
  wantedDepth: number,
): MenuRow[] | null {
  const place = landing(rows, from, to, wantedDepth);
  if (!place) return null;
  const end = blockEnd(rows, from);
  const shift = place.depth - rows[from]!.depth;
  const block = rows.slice(from, end).map((row) => ({ ...row, depth: row.depth + shift }));
  const rest = [...rows.slice(0, from), ...rows.slice(end)];
  return [...rest.slice(0, place.to), ...block, ...rest.slice(place.to)];
}

/** One keyboard step. Null when the item cannot go that way. */
export function stepRow(rows: readonly MenuRow[], from: number, step: MenuStep): MenuRow[] | null {
  const depth = rows[from]!.depth;
  const end = blockEnd(rows, from);
  const size = end - from;

  if (step === 'up' || step === 'in') {
    let before = from - 1;
    while (before >= 0 && rows[before]!.depth > depth) before -= 1;
    // The nearest shallower row is a parent, not a neighbour to pass or join.
    if (before < 0 || rows[before]!.depth < depth) return null;
    if (step === 'up') return moveRow(rows, from, before, depth);
    const moved = moveRow(rows, from, from, depth + 1);
    return moved && moved[from]!.depth === depth + 1 ? moved : null;
  }

  if (step === 'down') {
    if (end >= rows.length || rows[end]!.depth < depth) return null;
    return moveRow(rows, from, blockEnd(rows, end) - size, depth);
  }

  if (depth === 1) return null;
  let parent = from - 1;
  while (rows[parent]!.depth >= depth) parent -= 1;
  return moveRow(rows, from, blockEnd(rows, parent) - size, depth - 1);
}

export function replaceItem(
  items: readonly MenuItemDto[],
  id: string,
  change: (item: MenuItemDto) => MenuItemDto | null,
): MenuItemDto[] {
  return items.flatMap((item) => {
    if (item.id !== id) return [{ ...item, children: replaceItem(item.children, id, change) }];
    const next = change(item);
    return next ? [next] : [];
  });
}

/** An address typed by hand: a web page, an email, or `#` for a plain heading. */
export function typedAddress(text: string): string | null {
  const address = text.trim();
  return /^(#|https?:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i.test(address) ? address : null;
}
