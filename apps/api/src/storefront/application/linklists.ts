/**
 * Storefront · application/linklists.ts
 * The store's menus as a theme reads them: `linklists['main-menu'].links`.
 *
 * Addresses are worked out from the records, so a renamed page keeps its place
 * in the menu. An item whose record a visitor could not open is left out; one
 * that still has working items beneath it stays as a heading, because dropping
 * it would take those with it. The same goes for an address typed by hand that
 * leads to a part of this store that is switched off.
 * Layer: application.
 */

import { resolveLocaleChain, resolveTranslation } from '../../core/entity-toolkit/translations';
import type { ProductTranslationRow } from '../api/storefront-ports';
import { linklistDrop, type DropContext, type LinkRow, type LinklistRow } from '../domain';
import { asRecord } from './translated-data';

export interface MenuItemRecord {
  readonly id?: string;
  readonly title: string;
  readonly target: string;
  readonly url: string;
  readonly subjectId: string | null;
  readonly children?: readonly MenuItemRecord[];
}

/** The language a page is read in, and the one the store is written in. */
export interface ReadingLanguage {
  readonly locale: string;
  readonly defaultLocale: string;
}

interface ResolvedTarget {
  readonly url: string;
  readonly visible: boolean;
}

/** What the storefront needs from wherever menus are kept. */
export interface MenuReader<Type extends string = string> {
  menus(): Promise<
    readonly {
      readonly id?: string;
      readonly handle: string;
      readonly earlier?: readonly string[];
      readonly title: string;
      readonly items: unknown;
    }[]
  >;
  /** What the menus say in these languages, each record naming its menu. */
  translations?(locales: readonly string[]): Promise<readonly ProductTranslationRow[]>;
  offered(): Promise<readonly Type[]>;
  resolve(
    refs: readonly { readonly type: Type; readonly id: string }[],
  ): Promise<ReadonlyMap<string, ResolvedTarget>>;
}

/** The names themes compare `link.type` with. */
const LINK_TYPES: Readonly<Record<string, string>> = {
  home: 'frontpage_link',
  search: 'search_link',
  collection: 'collection_link',
  product: 'product_link',
  page: 'page_link',
  blog: 'blog_link',
  article: 'article_link',
  policy: 'policy_link',
  // Entries and their types are ours; `metaobject_link` is what themes know an entry's by.
  entry: 'metaobject_link',
  content_type: 'page_link',
  http: 'http_link',
};

const FREE = new Set(['home', 'search', 'http']);

export async function loadLinklists<Type extends string>(
  reader: MenuReader<Type>,
  path: string,
  language?: ReadingLanguage,
  /** Whether an address typed by hand leads anywhere. Absent, every one does. */
  leads: (address: string) => Promise<boolean> = async () => true,
): Promise<readonly LinklistRow[]> {
  const menus = await reader.menus();
  if (menus.length === 0) return [];

  const trees = menus.map((menu) => ({
    ...menu,
    items: Array.isArray(menu.items) ? (menu.items as readonly MenuItemRecord[]) : [],
  }));
  const offered = new Set<string>(await reader.offered());
  const refs = new Map<string, { type: Type; id: string }>();
  const typed = new Set<string>();
  const collect = (items: readonly MenuItemRecord[]): void => {
    for (const item of items) {
      if (item.target === 'http') typed.add(item.url);
      if (item.subjectId && offered.has(item.target)) {
        refs.set(`${item.target}:${item.subjectId}`, {
          type: item.target as Type,
          id: item.subjectId,
        });
      }
      collect(item.children ?? []);
    }
  };
  for (const tree of trees) collect(tree.items);
  const [targets, say, dead] = await Promise.all([
    reader.resolve([...refs.values()]),
    labelsIn(reader, language),
    Promise.all([...typed].map(async (url) => ((await leads(url)) ? [] : [url]))).then((urls) => new Set(urls.flat())),
  ]);

  const toLinks = (menuId: string | undefined, items: readonly MenuItemRecord[]): LinkRow[] =>
    items.flatMap((item) => {
      const children = toLinks(menuId, item.children ?? []);
      const target = targets.get(`${item.target}:${item.subjectId}`);
      const url = FREE.has(item.target) ? (item.target === 'http' && dead.has(item.url) ? null : item.url) : target?.visible ? target.url : null;
      if (url === null && children.length === 0) return [];
      const current = url !== null && url === path;
      return [
        {
          title: say(menuId, `item:${item.id}`, item.title),
          url: url ?? '#',
          type: LINK_TYPES[item.target] ?? 'http_link',
          current,
          // The home address starts every path, so it is only ever exact.
          active: current || (url !== null && url !== '/' && path.startsWith(`${url}/`)),
          children,
        },
      ];
    });

  return trees.map((tree) => ({
    handle: tree.handle,
    ...(tree.earlier ? { earlier: tree.earlier } : {}),
    title: say(tree.id, 'title', tree.title),
    links: toLinks(tree.id, tree.items),
  }));
}

/** What to print for a label: its translation, or the merchant's own words. */
async function labelsIn(
  reader: Pick<MenuReader, 'translations'>,
  language: ReadingLanguage | undefined,
): Promise<(menuId: string | undefined, field: string, source: string) => string> {
  if (!language || language.locale === language.defaultLocale || !reader.translations) {
    return (_menuId, _field, source) => source;
  }
  const { fallbackChain } = resolveLocaleChain({
    userLocale: language.locale,
    storeDefaultLocale: language.defaultLocale,
  });
  const held = await reader.translations(fallbackChain);
  return (menuId, field, source) =>
    resolveTranslation(
      held.filter((record) => record.ownerId === menuId).map(asRecord),
      field,
      fallbackChain,
      source,
    ).value;
}

/** Keyed by handle, which is how every theme reaches one. */
export function linklistsScope(
  rows: readonly LinklistRow[],
  context: DropContext,
): Readonly<Record<string, unknown>> {
  const byHandle = (names: (row: LinklistRow) => readonly string[]) =>
    rows.flatMap((row) => names(row).map((name) => [name, linklistDrop(row, context)] as const));
  // A menu that holds a handle now comes after, and so wins over one that did.
  return Object.fromEntries([
    ...byHandle((row) => row.earlier ?? []),
    ...byHandle((row) => [row.handle]),
  ]);
}
