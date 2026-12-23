/**
 * Web · tests/create-store.test.mjs
 * Opening a store offers what the store will have, and the answer does something.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';
import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';

const { CreateStore } = source('components/stores/CreateStore.tsx');

let unmount = async () => {};
afterEach(() => unmount());

const open = async (modules) => {
  api(({ body }) => ({ handle: body.handle }));
  unmount = await mount(element(CreateStore, { modules }));
};
const starts = () => all('Button', (props) => props.pressed !== undefined);
const words = () => starts().map((props) => props.children);

test('publishing comes first and is what is chosen; selling is offered only with the catalog', async () => {
  await open(['auth', 'content', 'storefront']);
  assert.deepEqual(words(), ['store.start.post', 'store.start.page', 'store.start.design']);
  assert.deepEqual(starts().map((props) => props.pressed), [true, false, false]);
  await unmount();
  await open(['content', 'storefront', 'catalog']);
  assert.equal(words().at(-1), 'store.start.sell');
});

test('the answer opens its screen in the new store', async () => {
  await open(['content', 'storefront']);
  await act(() => starts()[1].onClick());
  const { props } = submitOf();
  await act(() => props.onSubmit({ preventDefault() {} }));
  const { handle } = asked.at(-1).body;
  assert.equal(
    navigations[0],
    `push /enter/${handle}?returnPath=${encodeURIComponent(`/store/${handle}/pages/new`)}`,
  );
});

test('doing it later opens the home, and a refusal keeps the name', async () => {
  await open(['content']);
  await act(() => one('TextField').onChange('My notes'));
  await act(() => one('Link').onClick());
  assert.equal(navigations[0], `push /enter/${asked.at(-1).body.handle}`);

  api(() => { throw refuse(422, { detail: 'No' }); });
  await act(() => one('Link').onClick());
  assert.equal(one('TextField').value, 'My notes');
  assert.equal(all('Banner').length, 1);
});

test('every word is in both languages', async () => {
  await open(['content', 'storefront', 'catalog']);
  const shown = [
    ...words(), 'auth.storeStart', 'auth.storeStart.sub', 'store.create.defaultName',
    'store.create.submit', 'store.create.creating', 'store.create.skip', 'store.create.private',
  ];
  for (const key of shown) assert.ok(en[key] && fr[key] && en[key] !== fr[key], key);
});

/** The form is a real element here, so its handler is read where React keeps it. */
function submitOf() {
  const find = (node) => {
    if (node.nodeName === 'FORM') return node;
    for (const child of node.childNodes) {
      const found = find(child);
      if (found) return found;
    }
    return null;
  };
  const form = find(document.body);
  const key = Object.keys(form).find((name) => name.startsWith('__reactProps'));
  return { props: form[key] };
}
