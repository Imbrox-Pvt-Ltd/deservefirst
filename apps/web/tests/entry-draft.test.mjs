/**
 * Web · tests/entry-draft.test.mjs
 * An entry's unsaved words after the tab is gone: put back field by field, or
 * only offered to copy when readers have the entry by now.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { definition, entry, props } from './entry-form.mjs';
import { act, all, api, element, mount, one, source, window } from './mount.mjs';

const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');
const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { markOf } = source('lib/device-drafts.ts');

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
const crash = async (more = {}, typed = '<p>Paints</p>') => {
  const leave = await open(more);
  await act(() => name().onChange('Anna'));
  await act(() => bio().onChange(typed));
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
  assert.equal(navigator.clipboard.text, 'Name\nAnna\n\nBio\nPaints');
  assert.equal(name().value, 'Ann');
  await leave();
});

test('a reference put back is not called deleted, and has its name once saved', async () => {
  const chef = { key: 'chef', name: 'Chef', type: 'metaobject_reference', contentTypeId: 'd', required: false, description: null };
  const more = { definition: { ...definition, fields: [...definition.fields, chef] } };
  const said = () => all('Text').map(({ children }) => children);
  await crash();
  // As a choice from the picker is kept: its id and nothing else.
  for (const [key, text] of kept) {
    const draft = JSON.parse(text);
    draft.fields['values.chef'] = { was: markOf(null), now: 'bob' };
    kept.set(key, JSON.stringify(draft));
  }
  api(({ method, body }) => (method === 'GET'
    ? { definition: more.definition, entry, entries: [{ id: 'bob', name: 'Bob', status: 'published' }], files: [], records: [] }
    : { ...entry, ...body, version: 4 }));
  const leave = await open(more);
  await act(() => button('unsaved.device.restore').onClick());
  assert.ok(said().includes('customField.entry.nameToCome'));
  assert.ok(!said().includes('customField.entry.gone'));
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.ok(said().includes('Bob'));
  await leave();
});

test('a field that was emptied is offered again as emptied, and goes back only when asked', async () => {
  const written = { entry: { ...entry, values: { ...entry.values, bio: '<p>Written</p>' } } };
  await crash(written, '');
  const leave = await open(written);
  assert.equal(bio().value, '<p>Written</p>', 'nothing goes back by itself');
  await act(() => button('unsaved.device.restore').onClick());
  assert.deepEqual([name().value, bio().value ?? ''], ['Anna', '']);
  await leave();
});

test('a field that was emptied is kept as emptied', () => {
  const { entryParts, withEntryParts } = source('lib/entry-draft.ts');
  const saved = { values: { bio: 'B', name: 'Ann' }, listing: { title: '' }, handle: 'ann' };
  const parts = entryParts({ ...saved, values: { name: 'Ann' } }, ['name', 'bio']);
  assert.equal(parts['values.bio'], null);
  assert.deepEqual(withEntryParts(saved, { 'values.bio': null, 'listing.title': 'T' }), {
    values: { name: 'Ann' }, listing: { title: 'T' }, handle: 'ann',
  });
});
