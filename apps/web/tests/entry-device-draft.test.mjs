/**
 * Web · tests/entry-device-draft.test.mjs
 * What was typed into an entry and not saved is offered when it is opened again,
 * a field that was emptied included.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, element, mount, one, source, window } from './mount.mjs';

const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');
const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');

const field = (key, type) => ({ key, name: key, type, required: false, description: null });
const definition = { id: 'd', type: 'dish', name: 'Dish', version: 1, fields: [field('name', 'single_line_text'), field('note', 'single_line_text')] };
const entry = { id: 'e', definitionId: 'd', handle: 'pie', displayName: 'Pie', status: 'draft', version: 3, values: { name: 'Pie', note: 'Warm' } };

const kept = new Map();
window.localStorage = {
  get length() { return kept.size; },
  key: (at) => [...kept.keys()][at] ?? null,
  getItem: (key) => kept.get(key) ?? null,
  setItem: (key, value) => void kept.set(key, value),
  removeItem: (key) => void kept.delete(key),
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });

let leave = async () => {};
afterEach(() => leave());
const open = async () => {
  api(() => entry);
  leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' },
    element(MetaobjectEntryForm, { handle: 'shop', definition, entry, usedIn: [], rights: { manage: true, publish: true } }))));
  await act(() => {});
};
const input = (label) => all('TextField', (props) => props.label === label)[0];
const type = (label, value) => act(() => input(label).onChange(value));

test('unsaved fields of an entry are offered again, and put back only when asked', async () => {
  await open();
  await type('name', 'Apple pie');
  await type('note', '');
  await leave();

  await open();
  assert.equal(input('name').value, 'Pie', 'nothing goes back by itself');
  await act(() => one('Button', (props) => props.children === 'unsaved.device.restore').onClick());
  assert.equal(input('name').value, 'Apple pie');
  assert.equal(input('note').value ?? '', '');
});
