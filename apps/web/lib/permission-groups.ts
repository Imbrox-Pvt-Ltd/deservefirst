/**
 * Web · lib/permission-groups.ts
 * The permissions of a role, sorted under the headings of the permission tree.
 *
 * The API answers a flat list, because modules declare permissions one by one.
 * Forty boxes in alphabetical order put "View orders" beside "View
 * organization"; a person looks for the area first and the right second.
 * Layer: web/lib.
 */

/** In the order the tree shows them. A key belongs to the longest prefix it starts with. */
const GROUPS: readonly (readonly [id: string, prefixes: readonly string[]])[] = [
  ['store', ['store.read', 'store.activity.']],
  ['orders', ['orders.', 'checkout.', 'delivery.']],
  ['products', ['catalog.']],
  ['inventory', ['inventory.']],
  ['giftCards', ['giftCards.']],
  ['customers', ['customers.']],
  ['analytics', ['analytics.']],
  ['growth', ['referrals.']],
  ['discounts', ['discounts.']],
  ['content', ['content.']],
  ['files', ['files.']],
  ['onlineStore', ['store.themes.', 'store.messages.', 'store.preferences.', 'store.redirects.', 'store.domains.']],
  ['apps', ['apps.', 'store.apps.', 'themes.']],
  ['settings', ['store.settings.', 'store.staff.', 'store.partners.', 'store.webhooks.']],
  ['finance', ['finance.', 'payments.', 'store.billing.']],
  ['organization', ['organization.', 'stores.']],
];

export interface PermissionGroup<P> {
  readonly id: string;
  readonly permissions: readonly P[];
}

function groupOf(key: string): string {
  let best = { id: 'other', length: 0 };
  for (const [id, prefixes] of GROUPS) {
    for (const prefix of prefixes) {
      if (key.startsWith(prefix) && prefix.length > best.length) best = { id, length: prefix.length };
    }
  }
  return best.id;
}

/** What looks before what changes: "View" is the first row of every group. */
const VIEW = /\.read$/;

/** Empty headings are left out; a permission nobody sorted is under "Other", never lost. */
export function permissionGroups<P extends { readonly key: string }>(offered: readonly P[]): PermissionGroup<P>[] {
  const sorted = [...offered].sort((a, b) => Number(VIEW.test(b.key)) - Number(VIEW.test(a.key)));
  return [...GROUPS.map(([id]) => id), 'other']
    .map((id) => ({ id, permissions: sorted.filter(({ key }) => groupOf(key) === id) }))
    .filter(({ permissions }) => permissions.length > 0);
}

/**
 * What ticking one brings along: the right to look at what it changes.
 * Somebody who may change content and not see it has a role that does nothing.
 */
export function withItsView(key: string, offered: readonly string[]): readonly string[] {
  const parts = key.split('.');
  for (let end = parts.length - 1; end > 0; end -= 1) {
    const view = `${parts.slice(0, end).join('.')}.read`;
    if (view !== key && offered.includes(view)) return [key, view];
  }
  return [key];
}
