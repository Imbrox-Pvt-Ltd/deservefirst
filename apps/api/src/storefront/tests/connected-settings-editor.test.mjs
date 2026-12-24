/**
 * Storefront · tests/connected-settings-editor.test.mjs
 * What the theme editor stores for a setting that shows a field, and what it
 * refuses to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contentPickFrom, isContentPickType } from '../../../dist/storefront/domain/index.js';
import { applyEdit } from '../../../dist/storefront/domain/index.js';

const settings = [
  { type: 'text', id: 'title' }, { type: 'color', id: 'tint' }, { type: 'checkbox', id: 'wide' },
  { type: 'metaobject_list', id: 'entries', metaobject_type: 'recipe' }, { type: 'richtext', id: 'body' },
];
const schemas = { schemaFor: (type) => ({ one: { name: 'One', settings, blocks: [{ type: 'b', settings }] }, theme: { name: 'Theme', settings } })[type] };
const section = (id = 's', held = {}) => ({ id, type: 'one', settings: held, blocks: [], disabled: false });
const page = (sections, templatePath = 'templates/index.json') => ({ templatePath, sections, version: 1 });
const FIELD = '{{ metaobject.name.value }}';
const set = (document, patch, sectionId = 's') =>
  applyEdit(document, { action: { kind: 'update_settings', sectionId, settings: patch }, expectedVersion: 1 }, schemas, () => 'new');
const held = (document) => document.sections[0].settings;
const refused = (run, key) => assert.throws(run, (error) => error.reason === key, key);

test('connecting keeps the value from before, and disconnecting lets go of it', () => {
  const connected = set(page([section('s', { title: 'Fixed' })]), { title: FIELD, 'title:fixed': 'Fixed' });
  assert.deepEqual(held(connected), { title: FIELD, 'title:fixed': 'Fixed' });
  assert.deepEqual(held(set({ ...connected, version: 1 }, { tint: '#ffffff' })), { title: FIELD, 'title:fixed': 'Fixed', tint: '#ffffff' });
  assert.deepEqual(held(set({ ...connected, version: 1 }, { title: 'Fixed' })), { title: 'Fixed' });
});

test('a kept value is held to its setting, and is never a field itself', () => {
  assert.deepEqual(held(set(page([section()]), { title: FIELD, 'title:fixed': FIELD })), { title: FIELD });
  assert.deepEqual(held(set(page([section()]), { 'title:fixed': 'x' })), {}, 'nothing is kept for a setting that shows no field');
  assert.deepEqual(held(set(page([section()]), { 'gone:fixed': 'x', 'wide:fixed': true })), {});
  assert.doesNotMatch(held(set(page([section()]), { body: FIELD, 'body:fixed': '<p>a</p><script>x</script>' }))['body:fixed'], /script/);
});

test('only text has words around a field, and a setting shows fifty at most', () => {
  assert.equal(held(set(page([section()]), { title: `For ${FIELD}` })).title, `For ${FIELD}`);
  refused(() => set(page([section()]), { tint: `#${FIELD}` }), 'themes.error.setting.connectAlone');
  set(page([section()]), { title: FIELD.repeat(50) });
  refused(() => set(page([section()]), { title: FIELD.repeat(51) }), 'themes.error.setting.connectMax');
});

test('a template shows a hundred fields at most, and one with more can still be edited', () => {
  const full = [section('s', {}), section('t', { title: FIELD.repeat(50) }), { ...section('u'), blocks: [{ id: 'b', type: 'b', settings: { title: FIELD.repeat(50) }, disabled: false }] }];
  refused(() => set(page(full), { title: FIELD }), 'themes.error.connectMax');
  set(page(full), { title: 'Words' });
  const over = [section('s', { title: FIELD }), ...full.slice(1)];
  assert.equal(held(set(page(over), { tint: '#000000' })).tint, '#000000');
});

test('the theme’s own settings hold values only', () => {
  const theme = page([{ ...section('theme'), type: 'theme' }], 'config/settings_data.json');
  refused(() => set(theme, { title: FIELD }, 'theme'), 'themes.error.connectTheme');
  set(theme, { title: 'Words' }, 'theme');
});

test('a list of entries takes fifty', () => {
  const names = (count) => Array.from({ length: count }, (_, at) => `e${at}`);
  assert.equal(held(set(page([section()]), { entries: names(50) })).entries.length, 50);
  assert.throws(() => set(page([section()]), { entries: names(51) }));
});

test('what a picker asks for is read from a list of what it may', () => {
  for (const type of ['content_type', 'content_field', 'entry']) assert.equal(isContentPickType(type), true);
  for (const type of ['metaobject_entries', 'constructor', '', null, ['entry']]) assert.equal(isContentPickType(type), false);
  assert.deepEqual(contentPickFrom(new URLSearchParams('of=recipe&fits=text&kinds=url,color')).kinds, ['url', 'color']);
});
