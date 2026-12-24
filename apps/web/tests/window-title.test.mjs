/**
 * Web · tests/window-title.test.mjs
 * The browser tab says the store and the screen, and keeps saying them after
 * the router has put its own title back.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, element, mount, source } from './mount.mjs';

const { useWindowTitle, WindowPlaceContext } = source('../../packages/ui/src/components/window-title');

test('store, screen and brand, also when the title is changed behind it', async () => {
  let changed;
  globalThis.MutationObserver = class {
    constructor(run) { this.run = run; }
    observe() { changed = this.run; }
    disconnect() { changed = null; }
  };
  const Screen = ({ title }) => {
    useWindowTitle(title);
    return null;
  };
  const at = (title, place) => element(WindowPlaceContext, { value: { brand: 'Brand', place } }, element(Screen, { title }));
  document.title = 'Brand';
  const leave = await mount(at('Pages', 'Shop'));
  assert.equal(document.title, 'Shop · Pages · Brand');
  document.title = 'Brand';
  await act(() => changed());
  assert.equal(document.title, 'Shop · Pages · Brand');
  await leave();
  assert.equal(changed, null);
  await (await mount(at('Shop', 'Shop')))();
  assert.equal(document.title, 'Shop · Brand', 'nothing is said twice');
  delete globalThis.MutationObserver;
});
