/**
 * Content · domain/menu-links.ts
 * Whether each menu item still leads somewhere, and which menus are protected.
 *
 * An item stores the ID of the record it points at, never only its address.
 * That is what keeps a menu working when a page is renamed: the address is
 * worked out from the record each time, and the stored one is a fallback for a
 * record that is gone.
 * Layer: domain (pure).
 */

import { ContentInvariantError } from './content';
import { flatten, type Menu, type MenuItem, type MenuItemTarget } from './menu';

/** The link kinds that point at a record of this store. */
export type MenuSubjectTarget = Exclude<MenuItemTarget, 'home' | 'search' | 'http'>;

/** One record a menu may point at, as it stands now. */
export interface MenuLinkTarget {
  readonly type: MenuSubjectTarget;
  readonly id: string;
  readonly title: string;
  readonly url: string;
  /** Whether a visitor would get the page rather than a 404. */
  readonly visible: boolean;
}

/** Reading the records menus point at. The composition root supplies it. */
export interface MenuLinkTargets {
  /** Kinds this store can link to; products need the module that owns them. */
  offered(): Promise<readonly MenuSubjectTarget[]>;
  resolve(
    refs: readonly { readonly type: MenuSubjectTarget; readonly id: string }[],
  ): Promise<ReadonlyMap<string, MenuLinkTarget>>;
  search(type: MenuSubjectTarget, term: string): Promise<readonly MenuLinkTarget[]>;
}

export type MenuLinkState = 'ok' | 'unpublished' | 'deleted' | 'unavailable';

export interface MenuLinkReport {
  readonly itemId: string;
  readonly state: MenuLinkState;
  /** The record's own title, when it still exists. */
  readonly subjectTitle: string | null;
  readonly url: string;
}

/**
 * The two menus every theme expects. Their handles are fixed and they cannot be
 * deleted: a theme names them, and a store without them has no navigation.
 */
export const DEFAULT_MENUS: readonly { readonly handle: string; readonly name: 'mainMenu' | 'footer' }[] = [
  { handle: 'main-menu', name: 'mainMenu' },
  { handle: 'footer', name: 'footer' },
];

/** What a new store's first menus say, in the languages the platform speaks. */
const FIRST_MENU_WORDS = {
  en: { mainMenu: 'Main menu', footer: 'Footer menu', home: 'Home', blog: 'Blog', search: 'Search' },
  fr: { mainMenu: 'Menu principal', footer: 'Menu du pied de page', home: 'Accueil', blog: 'Blog', search: 'Recherche' },
};

/** The words for a store's locale; English where there are none. */
export function firstMenuWords(locale?: string | null): (typeof FIRST_MENU_WORDS)['en'] {
  return locale?.toLowerCase().split('-')[0] === 'fr' ? FIRST_MENU_WORDS.fr : FIRST_MENU_WORDS.en;
}

export function isDefaultMenu(handle: string): boolean {
  return DEFAULT_MENUS.some((menu) => menu.handle === handle);
}

export const targetKey = (type: string, id: string): string => `${type}:${id}`;

export function isSubjectTarget(target: string): target is MenuSubjectTarget {
  return ['collection', 'product', 'page', 'blog', 'article', 'policy', 'content_type', 'entry'].includes(target);
}

/** The records a set of items points at, each once. */
export function subjectsOf(
  items: readonly MenuItem[],
): readonly { type: MenuSubjectTarget; id: string }[] {
  const found = new Map<string, { type: MenuSubjectTarget; id: string }>();
  for (const item of flatten(items)) {
    if (item.subjectId === null || !isSubjectTarget(item.target)) continue;
    found.set(targetKey(item.target, item.subjectId), { type: item.target, id: item.subjectId });
  }
  return [...found.values()];
}

export function linkReports(
  items: readonly MenuItem[],
  targets: ReadonlyMap<string, MenuLinkTarget>,
  offered: readonly MenuSubjectTarget[],
): readonly MenuLinkReport[] {
  return flatten(items).map((item) => {
    if (!isSubjectTarget(item.target)) {
      return { itemId: item.id, state: 'ok', subjectTitle: null, url: item.url };
    }
    const target = targets.get(targetKey(item.target, item.subjectId ?? ''));
    const state: MenuLinkState = !offered.includes(item.target)
      ? 'unavailable'
      : !target
        ? 'deleted'
        : target.visible
          ? 'ok'
          : 'unpublished';
    return {
      itemId: item.id,
      state,
      subjectTitle: target?.title ?? null,
      url: target?.url ?? item.url,
    };
  });
}

/**
 * The tree as it should be stored: every internal address worked out here
 * rather than believed.
 *
 * A record that does not resolve is refused when it is NEW to this menu — a
 * mistyped id, or another store's. One the menu already held is kept with its
 * last address, so a merchant can still save a menu that has a dead link in it.
 */
export function withResolvedLinks(
  items: readonly MenuItem[],
  before: readonly MenuItem[],
  targets: ReadonlyMap<string, MenuLinkTarget>,
): readonly MenuItem[] {
  const known = new Map(
    flatten(before)
      .filter((item) => item.subjectId !== null)
      .map((item) => [targetKey(item.target, item.subjectId!), item.url]),
  );

  const resolve = (item: MenuItem): MenuItem => {
    const children = item.children.map(resolve);
    if (item.target === 'home') return { ...item, url: '/', subjectId: null, children };
    if (item.target === 'search') return { ...item, url: '/search', subjectId: null, children };
    if (!isSubjectTarget(item.target)) return { ...item, subjectId: null, children };
    // Left for `assertMenuValid`, which says which item is missing its record.
    if (item.subjectId === null) return { ...item, children };

    const key = targetKey(item.target, item.subjectId);
    const url = targets.get(key)?.url ?? known.get(key);
    if (url === undefined) {
      throw new ContentInvariantError(
        'items',
        `"${item.title}" points at a ${item.target} this store does not have`,
        'menu.error.targetMissing',
        { title: item.title },
      );
    }
    return { ...item, url, children };
  };

  return items.map(resolve);
}

export function assertHandleMayChange(menu: Menu, next: string): void {
  if (menu.handle === next || !isDefaultMenu(menu.handle)) return;
  throw new ContentInvariantError(
    'handle',
    `"${menu.handle}" is a default menu, so its handle cannot change`,
    'menu.error.handleProtected',
    { handle: menu.handle },
  );
}

export function assertMenuDeletable(menu: Menu): void {
  if (!isDefaultMenu(menu.handle)) return;
  throw new ContentInvariantError(
    'handle',
    `"${menu.handle}" is a default menu and cannot be deleted`,
    'menu.error.deleteProtected',
    { handle: menu.handle },
  );
}
