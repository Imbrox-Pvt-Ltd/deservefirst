/**
 * Web · tests/entry-draft.test.mjs
 * An entry's unsaved words after the tab is gone: put back field by field, or
 * only offered to copy when readers have the entry by now.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { entry, props } from './entry-form.mjs';
import { act, all, element, mount, one, source, window } from './mount.mjs';

const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');
const { DraftsOf } = source('components/platform/DeviceDraft.tsx');

let kept;
const open = async (more = {}) => {
  const leave = await mount(element(DraftsOf, { person: 'ann', store: 's1' }, element(MetaobjectEntryForm, { ...props, ...more })));
  await act(() => {});
  return leave;
};
const name = () => one('TextField', ({ label }) => /Name/.test(label));
const bio = () => one('RichTextEditor', ({ label }) => label === 'Bio');
const button = (label) => all('Button', ({ children }) => children === label)[0];

/** Types into both fields, and the tab dies. */
const crash = async () => {
  const leave = await open();
  await act(() => name().onChange('Anna'));
  await act(() => bio().onChange('<p>Paints</p>'));
  await new Promise((done) => setTimeout(done, 560));
  const before = new Map(kept);
  await leave();
  for (const [key, value] of before) kept.set(key, value);
};

beforeEach(() => {
  kept = new Map();
  window.localStorage = {
    get length() { return kept.size; },
    key: (at) => [...kept.keys()][at] ?? null,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  };
  let copied;
  globalThis.ClipboardItem = class { constructor(parts) { this.parts = parts; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { write: async ([item]) => { copied = await item.parts['text/plain'].text(); }, get text() { return copied; } },
  } });
});

test('what was typed goes back into the fields nobody saved since, and the rest can be copied', async () => {
  await crash();
  const leave = await open({ entry: { ...entry, version: 4, values: { ...entry.values, bio: '<p>Newer</p>' } } });
  await act(() => button('unsaved.device.restore').onClick());
  assert.deepEqual([name().value, bio().value], ['Anna', '<p>Newer</p>']);
  await act(() => button('unsaved.device.copy').onClick());
  assert.equal(navigator.clipboard.text, 'Paints');
  await leave();
});

test('an entry published meanwhile offers its author the words to copy, never to put back', async () => {
  await crash();
  const leave = await open({
    entry: { ...entry, status: 'published', publishedAt: '2020-01-01T00:00:00.000Z' }, rights: { manage: true, publish: false },
  });
  assert.equal(button('unsaved.device.restore'), undefined);
  await act(() => button('unsaved.device.copy').onClick());
  assert.equal(navigator.clipboard.text, 'Anna\n\nPaints');
  assert.equal(name().value, 'Ann');
  await leave();
});
