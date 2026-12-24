/**
 * Web · tests/field-kinds.test.mjs
 * Each kind of field in a form, and the screens where fields and their rules are made.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { NEW_CONTENT_TYPE, READY_MADE_FIELDS } from '@deservefirst/contracts';

import { act, all, api, arrow, asked, element, mount, one, refuse, source } from './mount.mjs';

const { FieldInput } = source('components/custom-fields/FieldInput.tsx');
const { FieldsCard } = source('components/custom-fields/FieldsCard.tsx');
const { StoreTime } = source('components/StoreTime.tsx');
const { fieldForm, fieldLines } = source('lib/custom-field-form.ts');

let leave = async () => {};
afterEach(() => leave());
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const text = (label) => one('TextField', (props) => props.label === label);
const button = (label) => one('Button', (props) => props.accessibilityLabel === label);
const sent = (method) => asked.filter((call) => call.method === method);

/** One input, and what it last answered. */
async function input(type, value, rules, more = {}) {
  let held;
  api(({ path }) => (path.includes('/field-choices/page') ? [{ id: 'p2', name: 'Terms', status: 'published' }] : []));
  leave = await mount(
    element(StoreTime, { clock: { timeZone: 'Europe/Paris', locale: 'en' } },
      element(FieldInput, {
        handle: 'shop', field: { name: 'F', type, description: null, contentTypeId: null, rules }, value,
        entries: new Map([['p1', { id: 'p1', name: 'About', status: 'published' }]]), files: new Map(),
        disabled: false, onChange: (next) => { held = next; }, onPicked: () => {}, ...more,
      })),
  );
  return () => held;
}

test('a moment is typed on the store’s clock and kept as the instant it means', async () => {
  const held = await input('date_time', '2026-07-01T10:00:00.000Z');
  assert.equal(text('F').value, '2026-07-01T12:00');
  await act(() => text('F').onChange('2026-12-23T09:30'));
  assert.equal(new Date(held()).toISOString(), '2026-12-23T08:30:00.000Z');
});

test('a link is its words and its address, and emptying both clears it', async () => {
  const held = await input('link', { text: 'Read', url: '/a' });
  await act(() => text('customField.link.url').onChange('/b'));
  assert.deepEqual(held(), { text: 'Read', url: '/b' });
  await leave();
  const cleared = await input('link', { text: '', url: '/a' });
  await act(() => text('customField.link.url').onChange(''));
  assert.equal(cleared(), null);
});

test('a list is added to, reordered and taken from, and stops at its limit', async () => {
  const held = await input('list.integer', ['1', '2'], { listMax: 3 });
  await act(() => button('F: customField.list.add').onClick());
  assert.deepEqual(held(), ['1', '2', '']);
  await act(() => button('customField.entry.up {"name":"customField.list.item {\\"name\\":\\"F\\",\\"position\\":2}"}').onClick());
  assert.deepEqual(held(), ['2', '1']);
  await leave();
  await input('list.integer', ['1', '2', '3'], { listMax: 3 });
  assert.equal(button('F: customField.list.add').disabled, true);
});

test('choices are picked from, and one no longer offered is still shown', async () => {
  await input('single_line_text', 'old', { choices: ['a', 'b'] });
  assert.deepEqual(one('Select').options.map(({ value }) => value), ['', 'old', 'a', 'b']);
});

test('a mixed field keeps what kind of thing was picked, and offers only the kinds it takes', async () => {
  const held = await input('list.mixed_reference', [{ kind: 'page', id: 'p1' }], { kinds: ['page', 'file'] });
  assert.equal(all('Button', (props) => props.accessibilityLabel === 'F: customField.add.article').length, 0);
  await act(() => button('F: customField.add.page').onClick());
  await settle();
  await act(() => button('customField.picker.choose {"name":"Terms"}').onClick());
  assert.deepEqual(held(), [{ kind: 'page', id: 'p1' }, { kind: 'page', id: 'p2' }]);
});

test('the rules are said beside the field before anybody breaks them', async () => {
  await input('integer', '', { min: 1, max: 9 });
  assert.equal(text('F').helpText, 'fieldRule.hint.min {"value":"1"} fieldRule.hint.max {"value":"9"}');
  await leave();
  await input('rating', '');
  assert.equal(text('F').helpText, 'fieldRule.hint.rating {"min":1,"max":5}');
});

const own = (key, more = {}) => ({
  id: key, owner: 'article', namespace: 'custom', key, name: key, description: null, type: 'single_line_text', contentTypeId: null,
  onStorefront: true, rules: {}, position: 0, pinned: true, filterable: false, uniqueValues: false, version: 1, ...more,
});

test('fields that are not pinned wait behind a button, unless one of them was refused', async () => {
  const card = (errorFor) => element(FieldsCard, {
    handle: 'shop', fields: { data: { definitions: [own('b', { pinned: false }), own('a')], values: {}, entries: [], files: [] }, kept: [], picked: () => {} },
    value: fieldForm({}), disabled: false, onChange: () => {}, errorFor,
  });
  api(() => []);
  leave = await mount(card(() => undefined));
  assert.deepEqual(all('TextField').map(({ label }) => label), ['a']);
  await act(() => one('Button', (props) => props.children === 'customField.more.one {"count":1}').onClick());
  assert.deepEqual(all('TextField').map(({ label }) => label), ['a', 'b']);
  await leave();
  leave = await mount(card((name) => (name === 'fields.custom.b' ? 'wrong' : undefined)));
  assert.equal(text('b').error, 'wrong');
});

test('a saved version reads as words: names, ratings, links and moments', () => {
  const definitions = [own('r', { type: 'rating' }), own('l', { type: 'link' }), own('m', { type: 'mixed_reference' }), own('t', { type: 'date_time' })];
  const values = {
    'custom.r': { value: 4, scale_min: 1, scale_max: 5 }, 'custom.l': { text: 'Go', url: '/a' },
    'custom.m': { kind: 'page', id: 'p1' }, 'custom.t': '2026-01-01T00:00:00.000Z',
  };
  assert.deepEqual(
    fieldLines({ definitions, values, entries: [], records: [{ id: 'p1', name: 'About', status: 'published' }], files: [] }, values, { yes: 'y', no: 'n', missing: '?', moment: () => 'New Year' }),
    ['r: 4/5', 'l: Go /a', 'm: About', 't: New Year'],
  );
});

const field = (key, more = {}) => ({ key, name: key, type: 'single_line_text', required: false, description: null, ...more });
const type = {
  id: 'd', type: 'recipe', name: 'Recipes', description: null, version: 4, displayNameKey: 'name',
  fields: [field('name'), field('servings', { type: 'integer' })], hiddenFields: [field('old')], settings: NEW_CONTENT_TYPE,
};
const openType = async (more = {}) => {
  leave = await mount(element(source('components/MetaobjectDefinitionDetail.tsx').MetaobjectDefinitionDetail, {
    handle: 'shop', definition: type, total: 2, contentTypes: [], canDefine: true, canPublish: true, reach: 'live',
    hidden: [{ key: 'old', name: 'old', type: 'single_line_text', records: 2 }], ...more,
  }));
};
const saveType = () => act(() => one('ContextualSaveBar').saveAction.onAction());

test('fields of a type are ruled, moved, removed and put back with the one Save', async () => {
  api(({ body }) => ({ ...type, ...body, version: 5 }));
  await openType();
  await act(() => button('servings: contentType.field.rules').onClick());
  await act(() => text('fieldRule.min').onChange('1'));
  await arrow('customField.order {"name":"servings","position":2,"count":2}', 'ArrowUp');
  await act(() => button('customField.entry.remove {"name":"name"}').onClick());
  assert.ok(all('Text').some(({ children }) => children === 'contentType.field.removed {"name":"name"}'));
  await act(() => button('hiddenField.back.named {"name":"old"}').onClick());
  await saveType();
  assert.deepEqual(sent('PATCH')[0].body.fields, [{ ...field('servings', { type: 'integer' }), rules: { min: '1' } }, field('old')]);
});

test('a new field keeps its place while its key is typed, even through a key that is taken', async () => {
  api(() => type);
  await openType({ total: 0 });
  await act(() => one('Button', (props) => props.children === 'metaobject.field.add').onClick());
  await act(() => all('Button', (props) => /: contentType\.field\.rules$/.test(props.accessibilityLabel)).at(-1).onClick());
  const key = () => all('TextField', (props) => props.label === 'metaobject.field.key').at(-1);
  await act(() => key().onChange('name'));
  assert.equal(key().disabled, false);
});

test('a refused rule is opened and said where it is', async () => {
  api(() => { throw refuse(422, { code: 'validation_failed', reason: 'fieldRule.error.pattern.lookAround', pointer: 'fields.name.rules.pattern' }); });
  await openType({ definition: { ...type, fields: [field('name', { rules: { pattern: 'a' } }), type.fields[1]] } });
  assert.equal(all('TextField', (props) => props.label === 'fieldRule.pattern').length, 0);
  await act(() => text('metaobjects.column.name').onChange('Other'));
  await saveType();
  assert.equal(text('fieldRule.pattern').error, 'fieldRule.error.pattern.lookAround');
});

test('erasing names the number of records and sends it', async () => {
  api(() => ({ deleted: true }));
  await openType();
  await act(() => button('hiddenField.erase: old').onClick());
  assert.equal(sent('DELETE').length, 0, 'asked first');
  const modal = one('Modal', (props) => props.title === 'hiddenField.erase.title {"name":"old"}');
  await act(() => modal.primaryAction.onAction());
  assert.match(sent('DELETE')[0].path, /metaobject-definitions\/d\/hidden-fields\/old\?records=2$/);
});

test('somebody who may not define types is offered none of it', async () => {
  api(() => type);
  await openType({ canDefine: false });
  assert.equal(all('Button', (props) => props.accessibilityLabel === 'hiddenField.erase: old').length, 0);
  assert.equal(button('customField.entry.remove {"name":"name"}').disabled, true);
});

test('a ready-made type takes the next free name and leaves the one there alone', async () => {
  api(() => type);
  leave = await mount(element(source('components/content-types/ReadyMadeTypes.tsx').ReadyMadeTypes, { handle: 'shop', taken: ['recipe', 'recipe_2'] }));
  assert.ok(all('Text').some(({ children }) => children === 'readyMade.taken {"type":"recipe","free":"recipe_3"}'));
  await act(() => button('readyMade.add.named {"name":"readyMade.type.recipe"}').onClick());
  const [{ path, body }] = sent('POST');
  assert.match(path, /metaobject-definitions$/);
  assert.equal(body.type, 'recipe_3');
  assert.deepEqual(body.fields[0], { key: 'name', type: 'single_line_text', required: true, rules: { maxLength: 255 }, name: 'readyMade.field.name' });
});

test('a post’s fields are reordered at once, and a ready-made one is offered only while it is missing', async () => {
  api(() => []);
  const missing = READY_MADE_FIELDS.article.slice(1).map(({ key }) => key);
  leave = await mount(element(source('components/custom-fields/FieldDefinitionList.tsx').FieldDefinitionList, {
    handle: 'shop', owner: 'article', fields: [own('subtitle'), own('b')], hidden: [], erased: [], canPublish: true,
  }));
  assert.equal(all('Button', (props) => String(props.accessibilityLabel).startsWith('readyMade.add.named')).length, missing.length);
  await arrow('customField.order {"name":"b","position":2,"count":2}', 'ArrowUp');
  assert.deepEqual(sent('PUT').map(({ body }) => body), [{ ids: ['b', 'subtitle'] }]);
});

test('pinned fields come first, each group is ordered by itself, and one press pins', async () => {
  api(() => []);
  leave = await mount(element(source('components/custom-fields/FieldDefinitionList.tsx').FieldDefinitionList, {
    handle: 'shop', owner: 'article', fields: [own('x', { pinned: false }), own('a'), own('y', { pinned: false, version: 7 }), own('b')],
    hidden: [], erased: [], canPublish: true,
  }));
  assert.deepEqual(all('Link', ({ url }) => /metafields\//.test(url)).map(({ children }) => children), ['a', 'b', 'x', 'y']);
  await arrow('customField.order {"name":"y","position":2,"count":2}', 'ArrowUp');
  await arrow('customField.order {"name":"x","position":1,"count":2}', 'ArrowUp');
  assert.deepEqual(sent('PUT').map(({ body }) => body), [{ ids: ['a', 'b', 'y', 'x'] }], 'the first of a group stays in it');
  await act(() => button('y: customField.pin').onClick());
  await act(() => button('a: customField.unpin').onClick());
  assert.deepEqual(sent('PATCH').map(({ path, body }) => [path.split('/').at(-1), body]), [['y', { version: 7, pinned: true }], ['a', { version: 1, pinned: false }]]);
});

test('a kind is one value or a list of them, and a kind that has no list is not asked', async () => {
  const chosen = [];
  api(() => []);
  const draw = async (value) => {
    await leave();
    leave = await mount(element(source('components/custom-fields/KindSelect.tsx').KindSelect, { label: 'K', value, disabled: false, onChange: (kind) => chosen.push(kind) }));
  };
  const many = () => all('Select', ({ label }) => label === 'fieldKind.many');
  await draw('integer');
  await act(() => many()[0].onChange('list'));
  await draw('list.integer');
  assert.deepEqual([one('Select', ({ label }) => label === 'K').value, many()[0].value], ['integer', 'list']);
  await act(() => one('Select', ({ label }) => label === 'K').onChange('date'));
  await act(() => one('Select', ({ label }) => label === 'K').onChange('boolean'));
  await act(() => many()[0].onChange('one'));
  assert.deepEqual(chosen, ['list.integer', 'list.date', 'boolean', 'integer']);
  await draw('boolean');
  assert.equal(many().length, 0);
});

test('every kind there is can be chosen', async () => {
  const { CUSTOM_FIELD_TYPES, itemKind } = await import('@deservefirst/contracts');
  leave = await mount(element(source('components/custom-fields/KindSelect.tsx').KindSelect, { label: 'K', value: 'integer', disabled: false, onChange: () => {} }));
  assert.deepEqual(one('Select', ({ label }) => label === 'K').options.flatMap(({ options }) => options).map(({ value }) => value).sort(), [...new Set(CUSTOM_FIELD_TYPES.map(itemKind))].sort());
});
