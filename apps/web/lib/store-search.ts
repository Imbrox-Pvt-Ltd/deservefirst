/**
 * Web · lib/store-search.ts
 * What the top-bar search looks through, and where a result opens.
 *
 * Each kind is an existing list asked for its first few matches, so a result
 * obeys the same permissions and the same module switch as the list itself.
 * Layer: web/lib.
 */

import { storePaths } from '@deservefirst/contracts';

type Row = Readonly<Record<string, unknown>>;

export interface SearchKind {
  readonly id: string;
  readonly moduleId: string;
  readonly permission: string;
  readonly labelKey: string;
  readonly endpoint: string;
  readonly list: (handle: string) => string;
  readonly title: (row: Row) => string;
  readonly open: (handle: string, id: string) => string;
}

const titleOf = (row: Row): string => String(row.title ?? '');

export const SEARCH_KINDS: readonly SearchKind[] = [
  { id: 'orders', moduleId: 'orders', permission: 'orders.read', labelKey: 'nav.store.orders', endpoint: '/orders/orders', list: storePaths.orders, title: (row) => String(row.reference ?? ''), open: storePaths.order },
  { id: 'products', moduleId: 'catalog', permission: 'catalog.read', labelKey: 'nav.store.products', endpoint: '/catalog/products', list: storePaths.products, title: titleOf, open: storePaths.product },
  { id: 'collections', moduleId: 'catalog', permission: 'catalog.read', labelKey: 'nav.store.collections', endpoint: '/catalog/collections', list: storePaths.collections, title: titleOf, open: storePaths.collection },
  { id: 'customers', moduleId: 'customers', permission: 'customers.read', labelKey: 'nav.store.customers', endpoint: '/customers/customers', list: storePaths.customers, title: (row) => String(row.displayName ?? row.email ?? ''), open: storePaths.customer },
  { id: 'articles', moduleId: 'content', permission: 'content.read', labelKey: 'nav.store.blogPosts', endpoint: '/content/blog_posts', list: storePaths.articles, title: titleOf, open: storePaths.article },
  { id: 'pages', moduleId: 'content', permission: 'content.read', labelKey: 'nav.store.pages', endpoint: '/content/pages', list: storePaths.pages, title: titleOf, open: storePaths.page },
  { id: 'menus', moduleId: 'content', permission: 'content.read', labelKey: 'nav.store.menus', endpoint: '/content/menus', list: storePaths.menus, title: titleOf, open: storePaths.menu },
];

export function searchKindsFor(
  available: ReadonlySet<string>,
  permissions: readonly string[],
): readonly SearchKind[] {
  return SEARCH_KINDS.filter(
    (kind) => available.has(kind.moduleId) && permissions.includes(kind.permission),
  );
}
