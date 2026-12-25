/**
 * UI · tests/navigation.test.mjs
 * The navigation composer, and the order of the rail it composes.
 *
 * Two kinds of test live here. The composer tests pin the two ways the menu
 * went wrong in practice — a module's entry appearing twice, and a module's
 * entry losing the reference icon — because both render as "the menu is broken"
 * long before anyone traces them to a merge rule.
 *
 * The order tests pin the information architecture itself as a literal
 * sequence, so a row that moves fails here by name. See the long comment above
 * them for why that literal is deliberate and must not be derived.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertNavigationParents,
  composeNavigation,
  coreNavigation,
  SETTINGS_NAV,
  SETTINGS_ORG_NAV,
} from '../dist/navigation.js';

const HANDLE = 'acme-us';

const GRANTS = new Set([
  'store.themes.read',
  'store.read', 'analytics.read', 'catalog.read', 'catalog.write', 'orders.read',
  'customers.read', 'inventory.read', 'content.read',
]);

const primary = (sections) => sections.find((section) => section.id === 'primary');
const itemOf = (sections, id) => primary(sections).items.find((item) => item.id === id);
const childOf = (sections, parentId, id) =>
  (itemOf(sections, parentId).children ?? []).find((child) => child.id === id);

/** `[id, label]` for a list of entries, which is what the rail is judged on. */
const rowsOf = (items) => items.map((item) => [item.id, item.label]);

/**
 * The rail, written out.
 *
 * Every other test in this file asks the composer a question. These four ask
 * nothing: they state the reference product's information architecture as a
 * literal sequence, so moving a row fails by name instead of passing quietly.
 *
 * **This literal is deliberate, and it is the one place in this repository a
 * copy of the rail is correct.** A test's expected value is an assertion, not a
 * second source of truth. Derive this from `coreNavigation()` and it agrees
 * with the model by construction — including when the model is wrong — which is
 * precisely the reorder it exists to catch. If a future reader is tempted to
 * "fix" these into reading the model, read the charter first: reordering the
 * rail is out of scope, because familiarity is the product. A store owner who
 * knows the reference admin must never have to re-learn where anything is.
 *
 * Read against the COMPOSED rail rather than the declaration, because the
 * composer sorts by `position`. Editing a position number reorders what a
 * merchant sees while leaving this file's declaration order untouched, so a
 * test that read only the literals would miss half of what it is here for —
 * which is why the last case pins the two against each other.
 */
test('the primary rail is these ten rows, in this order', () => {
  const sections = composeNavigation(HANDLE, [], GRANTS);

  assert.deepEqual(rowsOf(primary(sections).items), [
    ['home', 'Home'],
    ['orders', 'Orders'],
    ['products', 'Products'],
    ['customers', 'Customers'],
    ['growth', 'Growth'],
    ['discounts', 'Discounts'],
    ['content', 'Content'],
    ['markets', 'Markets'],
    ['finance', 'Finance'],
    ['analytics', 'Analytics'],
  ]);
});

test('the rail carries three sections, and Sales channels holds these two', () => {
  const sections = composeNavigation(HANDLE, [], GRANTS);

  assert.deepEqual(sections.map((section) => section.id), [
    'primary',
    'sales-channels',
    'apps',
  ]);
  assert.deepEqual(rowsOf(sections.find((s) => s.id === 'sales-channels').items), [
    ['online-store', 'Online Store'],
    ['agentic', 'Agentic'],
  ]);
  // Apps is a section modules fill, so an empty install shows it empty — not
  // absent. A section that disappears when nothing fills it is a rail that
  // changes shape per install.
  assert.deepEqual(sections.find((s) => s.id === 'apps').items, []);
});

test('the five sections with children open onto these children, in this order', () => {
  const sections = composeNavigation(HANDLE, [], GRANTS);
  const childIds = (id) => (itemOf(sections, id).children ?? []).map((child) => child.id);

  assert.deepEqual(childIds('orders'), ['drafts']);
  assert.deepEqual(childIds('products'), [
    'collections',
    'inventory',
    'purchase-orders',
    'transfers',
    'partner-catalogs',
    'gift-cards',
  ]);
  assert.deepEqual(childIds('customers'), ['segments', 'companies']);
  /**
   * Changed on evidence. `pages` was here because Content used to open the
   * Pages list; the reference's help documents Pages at Online Store > Pages,
   * and Themes and Preferences beside it. Its help states which rows each
   * section holds but not their order, so the ORDER of these two is ours.
   */
  assert.deepEqual(childIds('content'), ['metaobjects', 'files', 'menus', 'blog-posts']);
  const channel = sections
    .find((section) => section.id === 'sales-channels')
    .items.find((item) => item.id === 'online-store');
  assert.deepEqual(
    channel.children.map((child) => child.id),
    ['themes', 'pages', 'online-store-preferences'],
  );
});

test('the declared order and the rendered order are the same order', () => {
  /**
   * The composer sorts by `position`, so the order this file is written in and
   * the order a merchant sees are two different facts. They must agree: a
   * position number that disagrees with the declaration means the file reads
   * one way and renders another, and the next person to add a row lands it
   * somewhere other than where they put it.
   */
  const declared = coreNavigation(HANDLE);
  const composed = composeNavigation(HANDLE, [], GRANTS);

  for (const section of declared) {
    const rendered = composed.find((candidate) => candidate.id === section.id);
    assert.deepEqual(
      rendered.items.map((item) => item.id),
      section.items.map((item) => item.id),
      `section "${section.id}" renders in a different order than it is declared`,
    );
  }
});

/**
 * The settings rail's twenty-one rows, written out for the same reason.
 *
 * Two organisation rows above nineteen store rows, which is where the reference
 * product puts them — the organisation before the store inside it. Same rule as
 * above: a literal here, never a derivation.
 */
test('the settings rail is these twenty-three rows, in this order', () => {
  const rail = [...SETTINGS_ORG_NAV, ...SETTINGS_NAV];

  assert.equal(rail.length, 23);
  assert.deepEqual(rowsOf(rail), [
    ['organization-details', 'Organization'],
    ['organization-account', 'Users'],
    ['organization-account/security', 'Security'],
    ['network-policies', 'Network policies'],
    ['general', 'General'],
    ['plan', 'Plan'],
    ['billing', 'Billing'],
    ['payments', 'Payments'],
    ['checkout', 'Checkout'],
    ['customer_accounts', 'Customer accounts'],
    ['shipping', 'Shipping and delivery'],
    ['taxes', 'Taxes and duties'],
    ['locations', 'Locations'],
    ['markets', 'Markets'],
    ['apps', 'Apps'],
    ['sales_channels', 'Sales channels'],
    ['domains', 'Domains'],
    ['customer_events', 'Customer events'],
    ['notifications', 'Notifications'],
    ['custom_data', 'Metafields and metaobjects'],
    ['languages', 'Languages'],
    ['privacy', 'Customer privacy'],
    ['policies', 'Policies'],
  ]);
});

test('a module nests its entry under the reference parent it names', () => {
  const sections = composeNavigation(
    HANDLE,
    [
      {
        section: 'primary',
        position: 22,
        parentId: 'products',
        item: {
          id: 'inventory',
          label: 'Inventory',
          path: `/store/${HANDLE}/products/inventory`,
          permission: 'inventory.read',
        },
      },
    ],
    GRANTS,
  );

  assert.equal(childOf(sections, 'products', 'inventory').label, 'Inventory');
  // ...and does NOT also appear beside Products. Both showing was the bug.
  assert.equal(itemOf(sections, 'inventory'), undefined);
});

test('a contributed entry claims the reference slot rather than duplicating it', () => {
  const sections = composeNavigation(
    HANDLE,
    [
      {
        section: 'primary',
        position: 10,
        item: {
          id: 'orders',
          label: 'Requests',
          path: `/store/${HANDLE}/requests`,
          permission: 'orders.read',
        },
      },
    ],
    GRANTS,
  );

  const matching = primary(sections).items.filter((item) => item.id === 'orders');
  assert.equal(matching.length, 1);
  assert.equal(matching[0].label, 'Requests');
  assert.equal(matching[0].path, `/store/${HANDLE}/requests`);
});

test('claiming a slot clears its "not in this install" marker', () => {
  const before = itemOf(coreNavigation(HANDLE), 'markets');
  assert.equal(before.unavailable, true);

  const sections = composeNavigation(
    HANDLE,
    [
      {
        section: 'primary',
        position: 50,
        item: {
          id: 'markets',
          label: 'Markets',
          path: `/store/${HANDLE}/markets`,
          permission: 'store.read',
        },
      },
    ],
    GRANTS,
  );

  assert.equal(itemOf(sections, 'markets').unavailable, false);
});

test('a contributed entry without an icon keeps the reference icon', () => {
  // A DTO round-trip turns "no icon" into an explicit `undefined`, and a plain
  // spread let that erase the glyph — every module-owned section lost its icon
  // and rendered at child indentation.
  const sections = composeNavigation(
    HANDLE,
    [
      {
        section: 'primary',
        position: 30,
        item: {
          id: 'customers',
          label: 'Customers',
          path: `/store/${HANDLE}/customers`,
          permission: 'customers.read',
          icon: undefined,
        },
      },
    ],
    GRANTS,
  );

  assert.equal(itemOf(sections, 'customers').icon, 'customers');
});

test('a module may override the reference icon when it means to', () => {
  const sections = composeNavigation(
    HANDLE,
    [
      {
        section: 'primary',
        position: 30,
        item: {
          id: 'customers',
          label: 'Customers',
          path: `/store/${HANDLE}/customers`,
          permission: 'customers.read',
          icon: 'agentic',
        },
      },
    ],
    GRANTS,
  );

  assert.equal(itemOf(sections, 'customers').icon, 'agentic');
});

test('claiming a parent keeps children contributed by other modules', () => {
  const sections = composeNavigation(
    HANDLE,
    [
      {
        section: 'primary',
        position: 20,
        item: {
          id: 'products',
          label: 'Products',
          path: `/store/${HANDLE}/products`,
          permission: 'catalog.read',
        },
      },
      {
        section: 'primary',
        position: 21,
        parentId: 'products',
        item: {
          id: 'collections',
          label: 'Collections',
          path: `/store/${HANDLE}/collections`,
          permission: 'catalog.read',
        },
      },
    ],
    GRANTS,
  );

  assert.equal(childOf(sections, 'products', 'collections').label, 'Collections');
  assert.equal(childOf(sections, 'products', 'gift-cards').unavailable, true);
});

test('an entry is hidden when its permission is not granted', () => {
  const sections = composeNavigation(HANDLE, [], new Set(['store.read']));
  assert.equal(itemOf(sections, 'products'), undefined);
  assert.ok(itemOf(sections, 'home'));
});

test('a child may be hidden while its parent stays visible', () => {
  const sections = composeNavigation(
    HANDLE,
    [],
    new Set(['store.read', 'catalog.read']),
  );

  assert.ok(itemOf(sections, 'products'));
  assert.ok(childOf(sections, 'products', 'collections'));
  // inventory.read was not granted.
  assert.equal(childOf(sections, 'products', 'inventory'), undefined);
});

test('nesting under an unknown parent fails the boot rather than moving the entry', () => {
  assert.throws(
    () =>
      assertNavigationParents(HANDLE, [
        {
          section: 'primary',
          position: 1,
          parentId: 'prodcuts',
          item: { id: 'inventory', label: 'Inventory', path: '/x', permission: 'inventory.read' },
        },
      ]),
    /parentId "prodcuts"/,
  );
});

test('one module may nest under another module\'s entry', () => {
  assert.doesNotThrow(() =>
    assertNavigationParents(HANDLE, [
      {
        section: 'primary',
        position: 1,
        item: { id: 'claims', label: 'Claims', path: '/a', permission: 'store.read' },
      },
      {
        section: 'primary',
        position: 2,
        parentId: 'claims',
        item: { id: 'appeals', label: 'Appeals', path: '/b', permission: 'store.read' },
      },
    ]),
  );
});
