/**
 * Web · tests/content-type-settings.test.mjs
 * What a content type's settings screen offers, sends and says when refused.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { NEW_CONTENT_TYPE } from '@deservefirst/contracts';

import { act, all, api, arrow, asked, element, mount, one, source } from './mount.mjs';

const field = (key, type) => ({ key, name: key, type, required: false, description: null });
const definition = {
  id: 'd', type: 'recipe', name: 'Recettes d’été', description: null, version: 4, displayNameKey: 'name',
  fields: [field('name', 'single_line_text'), field('photo', 'file_reference'), field('servings', 'integer')],
  hiddenFields: [], settings: NEW_CONTENT_TYPE,
};

let leave = async () => {};
afterEach(() => leave());

const open = async (over = {}, more = {}) => {
  leave = await mount(element(source('components/MetaobjectDefinitionDetail.tsx').MetaobjectDefinitionDetail, {
    handle: 'shop', definition: { ...definition, ...over }, total: 0, contentTypes: [], canDefine: true, canPublish: true, reach: 'live', ...more,
  }));
};
const named = (kind, label) => one(kind, (props) => props.label === label);
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const sent = () => asked.findLast(({ method }) => method === 'PATCH').body;

test('turning pages on proposes an address, and only what changed is sent', async () => {
  api(() => definition);
  await open();
  assert.equal(all('TextField', (props) => props.label === 'contentType.address').length, 0);
  await act(() => named('Checkbox', 'contentType.hasPages').onChange(true));
  assert.equal(named('TextField', 'contentType.address').value, 'recettes-d-ete');
  await save();
  assert.deepEqual(sent().settings, { hasPages: true, address: 'recettes-d-ete' });
});

test('an address is kept while pages are off, and comes back with them', async () => {
  api(() => definition);
  await open({ settings: { ...NEW_CONTENT_TYPE, address: 'recipes' } });
  await act(() => named('Checkbox', 'contentType.hasPages').onChange(true));
  assert.equal(named('TextField', 'contentType.address').value, 'recipes');
});

test('each setting offers only the fields that fit it', async () => {
  api(() => definition);
  await open({ settings: { ...NEW_CONTENT_TYPE, hasPages: true, address: 'recipes' } });
  const offered = (label) => named('Select', label).options.map(({ value }) => value);
  assert.deepEqual(offered('contentType.thumbnailKey'), ['', 'photo']);
  assert.deepEqual(offered('contentType.seoTitleKey'), ['', 'name']);
});

test('somebody who may not define types can look and not change', async () => {
  api(() => definition);
  await open({}, { canDefine: false });
  assert.equal(named('Checkbox', 'contentType.hasPages').disabled, true);
  assert.ok(all('Banner', ({ title }) => title === 'cms.readOnly.title').length === 1);
});

test('moving an address says what happens to the old one, and lets it be declined', async () => {
  const settings = { ...NEW_CONTENT_TYPE, hasPages: true, address: 'recipes' };
  api(() => ({ ...definition, settings }));
  await open({ settings });
  const redirect = () => all('Checkbox', (props) => props.label === 'contentType.address.redirect')[0];
  assert.equal(redirect(), undefined);
  await act(() => named('TextField', 'contentType.address').onChange('dishes'));
  assert.equal(redirect().checked, true);
  await save();
  assert.deepEqual([sent().settings, sent().createRedirects], [{ address: 'dishes' }, true]);
  // Saved: the next move is asked about afresh.
  await act(() => named('TextField', 'contentType.address').onChange('meals'));
  assert.equal(redirect().checked, true);
  await act(() => redirect().onChange(false));
  await save();
  assert.equal(sent().createRedirects, false);
  // Nobody could open them, so there is nothing to redirect.
  await act(() => named('Checkbox', 'contentType.hasPages').onChange(false));
  assert.equal(redirect(), undefined);
});

test('while readers have entries, somebody who may not publish sees why the type is fixed before touching it', async () => {
  api(() => definition);
  const hidden = [{ key: 'old', name: 'old', type: 'single_line_text', records: 1, published: 1 }];
  const settings = { ...NEW_CONTENT_TYPE, hasPages: true, address: 'recipes' };
  const more = { ...definition, settings, hiddenFields: [field('old', 'single_line_text')] };
  const fixed = () => ({
    delete: one('Page').moreActions.find(({ content }) => content === 'metaobject.type.delete').disabled,
    name: named('TextField', 'metaobjects.column.name').disabled,
    title: named('Select', 'metaobject.displayName').disabled,
    pages: named('Checkbox', 'contentType.hasPages').disabled,
    themes: named('Checkbox', 'contentType.onStorefront').disabled,
    address: named('TextField', 'contentType.address').disabled,
    kind: all('Select', ({ label }) => label === 'name: metaobjects.column.type')[0].disabled,
    fieldName: all('TextField', ({ label }) => label === 'metaobject.field.name')[0].disabled,
    remove: one('Button', (props) => props.accessibilityLabel === 'customField.entry.remove {"name":"photo"}').disabled,
    back: one('Button', (props) => props.accessibilityLabel === 'hiddenField.back.named {"name":"old"}').disabled,
    erase: one('Button', (props) => props.accessibilityLabel === 'hiddenField.erase: old').disabled,
  });
  const said = () => all('Text').map(({ children }) => children);
  for (const [reach, sentence] of [['live', 'content.live.always'], ['scheduled', 'content.live.scheduled']]) {
    await open(more, { total: 2, reach, canPublish: false, hidden });
    assert.deepEqual([...new Set(Object.values(fixed()))], [true], JSON.stringify(fixed()));
    assert.ok(said().includes(sentence));
    await leave();
  }
  for (const rights of [{ reach: 'live', canPublish: true }, { reach: 'draft', canPublish: false }]) {
    await open(more, { total: 2, hidden, ...rights });
    assert.ok(Object.values(fixed()).every((is) => !is), JSON.stringify(fixed()));
    assert.ok(!said().some((words) => String(words).startsWith('content.live.')));
    await leave();
  }
});

test('and they can still add a field, take that one away again, move fields and write notes', async () => {
  api(() => definition);
  await open({ hiddenFields: [field('old', 'single_line_text')] }, {
    total: 2, reach: 'live', canPublish: false, hidden: [{ key: 'old', name: 'old', type: 'single_line_text', records: 1, published: 0 }],
  });
  const press = (label) => act(() => one('Button', (props) => props.accessibilityLabel === label).onClick());
  await press('hiddenField.back.named {"name":"old"}');
  await press('customField.entry.remove {"name":"old"}');
  await act(() => one('Button', (props) => props.children === 'metaobject.field.add').onClick());
  await act(() => all('TextField', ({ label }) => label === 'metaobject.field.name').at(-1).onChange('Time'));
  await arrow('customField.order {"name":"photo","position":2,"count":4}', 'ArrowUp');
  await press('photo: contentType.field.rules');
  await act(() => named('TextField', 'customField.description').onChange('Square'));
  await save();
  assert.deepEqual(sent().fields.map(({ name, description }) => [name, description]), [['photo', 'Square'], ['name', null], ['servings', null], ['Time', null]]);
});

const names = { locale: 'fr', locales: ['en', 'fr'], translatable: ['fr'], entries: [
  { field: 'name', source: 'Recipes', value: '', outdated: false },
  { field: 'fields.servings', source: 'servings', value: '', outdated: false },
] };

test('its names and those of its fields are translated on its own page', async () => {
  api(() => names);
  await open({ settings: { ...NEW_CONTENT_TYPE, translatable: true } }, { translations: names });
  assert.deepEqual(one('TranslationsPanel').entries.map(({ field }) => field), ['name', 'fields.servings']);
  await act(() => one('TranslationsPanel').onChange('fields.servings', 'Portions'));
  await act(() => one('Button', ({ children }) => children === 'product.translations.save').onClick());
  assert.deepEqual(sent(), { locale: 'fr', values: { 'fields.servings': 'Portions' } });
});

test('a type that is not translated offers no other language', async () => {
  api(() => names);
  await open({ settings: { ...NEW_CONTENT_TYPE, translatable: false } }, { translations: names });
  assert.equal(all('TranslationsPanel').length, 0);
});

test('an entry that waits for its day is not called active in the list', async () => {
  const now = Date.parse('2026-01-02T00:00:00Z');
  const entry = (id, status, publishedAt) => ({ id, handle: id, displayName: id, status, publishedAt, values: {}, version: 1 });
  leave = await mount(element(source('components/content/EntryIndex.tsx').EntryIndex, {
    handle: 'shop', definition, connection: { nodes: [], pageInfo: {} }, search: '', views: [], clock: { timeZone: 'UTC', locale: 'en' }, now,
    list: { fields: [], ready: true, done: 0, total: 0, repeated: 0 }, rights: { manage: true, publish: true, define: true },
  }));
  const screen = one('ListScreen');
  const words = (row) => JSON.stringify(screen.columns.find(({ id }) => id === 'status').render(row));
  assert.match(words(entry('a', 'published', '2020-01-01T00:00:00Z')), /metaobject\.status\.published/);
  assert.match(words(entry('b', 'published', '2999-01-01T00:00:00Z')), /metaobject\.status\.scheduled.*metaobject\.schedule\.from/);
  assert.match(words(entry('c', 'draft', null)), /metaobject\.status\.draft/);
  // The list is the first screen of a type, so the type and the file are reached from here.
  assert.deepEqual([...screen.secondaryActions.map(({ label }) => label), ...screen.moreActions.map(({ content }) => content)], ['fieldList.type', 'entryImport.export', 'entryImport.import']);
  assert.equal(screen.backAction.url, '/store/shop/content/metaobjects');
  assert.deepEqual(screen.bulkActions.map(({ label }) => label).slice(0, 2), ['cms.bulk.active', 'cms.bulk.draft']);
});

test('a description is changed on its own, and Discard puts everything back', async () => {
  api(() => definition);
  await open();
  const bar = () => all('ContextualSaveBar');
  assert.equal(bar().length, 0);
  await act(() => named('TextField', 'metaobjects.column.description').onChange('What we cook'));
  await act(() => one('Button', (props) => props.accessibilityLabel === 'customField.entry.remove {"name":"photo"}').onClick());
  await act(() => bar()[0].discardAction.onAction());
  assert.deepEqual([bar().length, named('TextField', 'metaobjects.column.description').value, all('TextField', ({ label }) => label === 'metaobject.field.name').length], [0, '', 3]);
  await act(() => named('TextField', 'metaobjects.column.description').onChange('What we cook'));
  await save();
  assert.equal(sent().description, 'What we cook');
});
