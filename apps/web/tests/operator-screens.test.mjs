/**
 * Web · tests/operator-screens.test.mjs
 * What only looking at the operator's screens showed: a menu row and its screen
 * share a name, a search result says why it matched, a store's name is a link.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { act, all, element, mount, source, text } from './mount.mjs';

const { OPERATOR_DESTINATIONS } = source('lib/operator-nav.ts');
const { isIconName } = source('../../packages/ui/src/components/icons.tsx');
const { PlatformApps } = source('components/PlatformApps.tsx');
const { PlatformSearch } = source('components/platform/PlatformSearch.tsx');

test('the Apps screen has the name its menu row has', async () => {
  const leave = await mount(element(PlatformApps, { apps: [] }));
  const row = OPERATOR_DESTINATIONS.find(({ id }) => id === 'apps');
  const { t } = source('../../packages/ui/src/i18n/translate.ts');
  assert.ok([row.labelKey, t?.(row.labelKey)].includes(all('Page')[0].title), all('Page')[0].title);
  await leave();
});

test('every row of the operator menu has a drawing the kit knows', () => {
  for (const { id, icon } of OPERATOR_DESTINATIONS) assert.ok(isIconName(icon), id);
});

test('a store found by its organisation shows the organisation', async () => {
  const stores = [{ storeId: 's1', name: 'Shop 9', handle: 'shop-9', organizationName: 'Acme Group' }];
  const leave = await mount(element(PlatformSearch, {
    query: 'acme',
    found: { modules: { ok: true, modules: [] }, stores: { ok: true, stores, after: null } },
  }));
  assert.match(text(), /shop-9 · Acme Group/);
  await leave();
});

test('a store in the list opens by a link, which a keyboard can reach', () => {
  const list = readFileSync(new URL('../components/platform/PlatformStores.tsx', import.meta.url), 'utf8');
  assert.match(list, /rowHref=\{\(row\) => `\/platform\/stores\/\$\{encodeURIComponent\(row\.id\)\}`\}/);
});

test('what will be saved is announced until it is saved', async () => {
  const React = createRequire(import.meta.url)('react');
  const { ModuleStorePicker } = source('components/platform/ModuleStorePicker.tsx');
  const shop = { storeId: 's1', name: 'Shop 9', handle: 'shop-9', organizationName: 'Acme Group' };
  const saved = {
    query: '', answered: '', stores: [shop], hasMore: false, error: null, loading: false,
    search() {}, more() {}, reload() {},
  };
  let save;
  function Screen() {
    const [removed, setRemoved] = React.useState([]);
    save = () => setRemoved([]);
    return element(ModuleStorePicker, {
      missing: false, saved, added: [], removed, disabled: false,
      onAdd() {}, onRemove: (store) => setRemoved([store]), onUndo: () => setRemoved([]),
    });
  }
  const leave = await mount(element(Screen));
  assert.match(text(), /shop-9 · Acme Group/, 'two stores of one name can be told apart');
  const press = (words) => act(() => all('Button', (props) => props.children === words || props.accessibilityLabel?.includes(words))[0].onClick());
  await press('platform.picker.remove');
  assert.match(text(), /platform\.picker\.said\.removed/);
  await act(() => save());
  assert.doesNotMatch(text(), /platform\.picker\.said/);
  await leave();
});
