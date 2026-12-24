/**
 * Web · tests/new-type-form.test.mjs
 * A new content type: keys made from names, several fields in one save, and a
 * Save that says what it is waiting for.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { NewTypeForm } = source('components/content-types/NewTypeForm.tsx');

let leave = async () => {};
afterEach(() => leave());

const open = async (contentTypes = []) => {
  leave = await mount(element(NewTypeForm, { handle: 'shop', contentTypes }));
};
const inputs = (label) => all('TextField', (props) => props.label === label);
const type = (label, value, at = 0) => act(() => inputs(label)[at].onChange(value));
const [NAME, KEY, FIELD, FIELD_KEY] = ['metaobjects.column.name', 'newType.key', 'metaobject.field.name', 'metaobject.field.key'];
const says = (key) => all('Text').some(({ children }) => String(children).startsWith(key));
const waits = () => one('Page').primaryAction.disabled;
const addField = () => act(() => one('Button', ({ children }) => children === 'metaobject.field.add').onClick());
const save = () => act(() => one('Page').primaryAction.onAction());

test('the key is made from the name until somebody types their own', async () => {
  api(() => null);
  await open([{ id: 't1', name: 'Recettes', type: 'recettes_d_ete' }]);
  await type(NAME, 'Recettes');
  assert.equal(inputs(KEY)[0].value, 'recettes');
  await type(NAME, 'Recettes d’été');
  assert.equal(inputs(KEY)[0].value, 'recettes_d_ete_2', 'the next free one');
  await type(KEY, 'mine');
  await type(NAME, 'Something else');
  assert.equal(inputs(KEY)[0].value, 'mine');
  await type(KEY, '');
  assert.equal(inputs(KEY)[0].value, 'something_else');
  await type(NAME, '料理');
  assert.equal(inputs(KEY)[0].value, 'content_type', 'a name no key can be made from');
});

test('a Save that cannot be pressed says why, one thing after another', async () => {
  api(() => null);
  await open([{ id: 't1', name: 'Dish', type: 'dish' }]);
  const expect = (reason) => assert.deepEqual([waits(), says(reason)], [true, true], reason);
  expect('newType.why.name');
  await type(NAME, 'Soup');
  expect('newType.why.field');
  await type(KEY, 'Not a key');
  expect('content.error.typeKey');
  await type(KEY, 'dish');
  expect('content.error.typeTaken');
  await type(KEY, '');
  await type(FIELD, 'Title');
  assert.equal(waits(), false);
  await addField();
  expect('newType.why.field');
  await type(FIELD, 'Other', 1);
  await type(FIELD_KEY, 'title', 1);
  // The first makes way, because its key is still made from its name.
  assert.deepEqual([waits(), ...inputs(FIELD_KEY).map(({ value }) => value)], [false, 'title_2', 'title']);
  await type(FIELD_KEY, 'title', 0);
  expect('content.error.fieldRepeated');
});

test('several fields go in one save, and the new type opens', async () => {
  api(({ method }) => (method === 'POST' ? { id: 'new' } : null));
  await open();
  await type(NAME, ' Recipe ');
  await type(FIELD, 'Full name');
  await addField();
  await addField();
  await type(FIELD, 'Full name', 1);
  await type(FIELD, 'Steps', 2);
  await act(() => all('Select', ({ label }) => label === 'metaobjects.column.type')[2].onChange('rich_text'));
  await save();
  const { path, body } = asked.findLast(({ method }) => method === 'POST');
  assert.match(path, /\/content\/metaobject-definitions$/);
  assert.deepEqual([body.type, body.name, body.displayNameKey], ['recipe', 'Recipe', 'full_name']);
  assert.deepEqual(body.fields.map((field) => [field.key, field.name, field.type, field.required]), [
    ['full_name', 'Full name', 'single_line_text', true], ['full_name_2', 'Full name', 'single_line_text', false], ['steps', 'Steps', 'rich_text', false],
  ]);
  assert.ok(navigations.some((to) => String(to).endsWith('/content/metaobjects/new')), JSON.stringify(navigations));
});

test('a refusal is said, and nothing typed is lost', async () => {
  api(() => { throw refuse(422, { reason: 'content.error.typeTaken', params: { type: 'recipe' } }); });
  await open();
  await type(NAME, 'Recipe');
  await type(FIELD, 'Title');
  await save();
  assert.ok(says('content.error.typeTaken'));
  assert.deepEqual([inputs(NAME)[0].value, inputs(FIELD)[0].value, waits()], ['Recipe', 'Title', false]);
});
