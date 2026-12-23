/**
 * Web · lib/menu-items-to.ts
 * Which menu items lead to one of the store's own records.
 * Layer: web/lib.
 */

export type MenuLinkKind = 'page' | 'blog' | 'article' | 'content_type' | 'entry';

interface LinkedItem {
  readonly target: string;
  readonly subjectId: string | null;
  readonly children?: readonly LinkedItem[];
}

export interface LinkedMenu {
  readonly title: string;
  readonly items: readonly LinkedItem[];
}

export function menuItemsLeadingTo(
  menus: readonly LinkedMenu[],
  target: MenuLinkKind,
  ids: readonly string[],
): { readonly count: number; readonly menus: readonly string[] } {
  const within = (items: readonly LinkedItem[] = []): number =>
    items.reduce(
      (sum, item) =>
        sum +
        Number(item.target === target && item.subjectId !== null && ids.includes(item.subjectId)) +
        within(item.children),
      0,
    );
  const counted = menus.map((menu) => ({ title: menu.title, count: within(menu.items) }));
  const linked = counted.filter((menu) => menu.count > 0);
  return {
    count: linked.reduce((sum, menu) => sum + menu.count, 0),
    menus: linked.map((menu) => menu.title),
  };
}
