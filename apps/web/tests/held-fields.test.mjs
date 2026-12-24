/**
 * Web · tests/held-fields.test.mjs
 * A field that published content fills, seen by somebody who may not publish:
 * what is fixed says so before it is touched, and the rest stays theirs.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, given, mount, navigations, one, refuse, source } from './mount.mjs';

const { CustomDataSettings } = source('components/CustomDataSettings.tsx');

const field = {
  id: 'f1', owner: 'article', namespace: 'custom', key: 'mood', name: 'Mood', description: null, type: 'single_line_text',
  contentTypeId: null, rules: { choices: ['Calm', 'Loud'], maxLength: 9 }, position: null, pinned: true, filterable: false,
  uniqueValues: false, onStorefront: true, version: 1,
};
const gone = (published) => ({
  id: 'f2', namespace: 'custom', key: 'subtitle', name: 'Subtitle', type: 'single_line_text', contentTypeId: null, records: 2, published,
});
const data = (view, more = {}) => ({
  view: { owner: 'article', field: view }, fields: [field], contentTypes: [], hidden: [], erased: [], reaches: [], canPublish: false, ...more,
});

let leave = async () => {};
afterEach(() => leave());
const open = async (view, more) => {
  await leave();
  api(() => field);
  leave = await mount(element(CustomDataSettings, { handle: 'shop', data: data(view, more) }));
};
const named = (kind, label) => one(kind, (props) => props.label === label);
const said = () => all('Text').map(({ children }) => children);
const fixed = () => ({
  shown: named('Checkbox', 'customField.onStorefront').disabled,
  choices: named('TextField', 'fieldRule.choices').disabled,
  delete: one('Button', ({ children }) => children === 'customField.delete').disabled,
});

test('one that live or scheduled content fills says why it is fixed, and its label is still theirs', async () => {
  for (const [reach, sentence] of [['live', 'content.live.always'], ['scheduled', 'content.live.scheduled']]) {
    await open('f1', { reaches: [{ id: 'f1', reach }] });
    assert.deepEqual(fixed(), { shown: true, choices: true, delete: true });
    assert.ok(said().includes(sentence) && said().includes('customField.held.shown'));
    assert.equal(named('TextField', 'customField.name').disabled, false);
    assert.equal(named('TextField', 'fieldRule.maxLength').disabled, false);
  }
  await act(() => named('TextField', 'customField.name').onChange('Tone'));
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.equal(asked.find(({ method }) => method === 'PATCH').body.name, 'Tone');
});

test('a private one may go, and may not be shown', async () => {
  await open('f1', { fields: [{ ...field, onStorefront: false }], reaches: [{ id: 'f1', reach: 'live' }] });
  assert.deepEqual(fixed(), { shown: true, choices: false, delete: false });
  assert.ok(said().includes('customField.held.private'));
});

test('nothing is fixed for somebody who may publish, nor while only drafts fill it', async () => {
  for (const more of [{ canPublish: true, reaches: [{ id: 'f1', reach: 'live' }] }, { reaches: [{ id: 'f1', reach: 'draft' }] }]) {
    await open('f1', more);
    assert.deepEqual(fixed(), { shown: false, choices: false, delete: false });
    assert.ok(!said().some((words) => /content\.live|customField\.held/.test(String(words))));
  }
});

test('a deleted one that published content fills is not added again nor erased, and says why', async () => {
  const add = () => one('Button', ({ accessibilityLabel }) => accessibilityLabel === 'readyMade.add.named {"name":"readyMade.field.subtitle"}').disabled;
  const erase = () => one('Button', ({ accessibilityLabel }) => accessibilityLabel === 'hiddenField.erase: Subtitle').disabled;
  await open(null, { hidden: [gone(1)] });
  assert.deepEqual([add(), erase()], [true, true]);
  assert.ok(said().includes('customField.held.back') && said().includes('hiddenField.held'));
  for (const more of [{ hidden: [gone(1)], canPublish: true }, { hidden: [gone(0)] }]) {
    await open(null, more);
    assert.deepEqual([add(), erase()], [false, false]);
    assert.ok(!said().includes('hiddenField.held'));
  }
});

test('typing the name of such a field says so before Save, and keeping it private is free', async () => {
  await open('create', { hidden: [gone(1)] });
  const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
  const posted = () => asked.filter(({ method }) => method === 'POST').length;
  await act(() => named('TextField', 'customField.name').onChange('Subtitle'));
  assert.ok(said().includes('customField.held.back'));
  await save();
  assert.equal(posted(), 0);
  assert.equal(named('TextField', 'customField.key').error, 'customField.held.back');
  await act(() => named('Checkbox', 'customField.onStorefront').onChange(false));
  await save();
  assert.equal(posted(), 1);
});

test('erasing names the number first and sends it, and what was erased stays on the list', async () => {
  const erased = [{ id: 'e1', name: 'Old', records: 3, by: 'Ada', at: '2026-01-02T03:04:05.000Z' }, { id: 'e2', name: 'One', records: 1, by: null, at: '2026-01-02T03:04:05.000Z' }];
  await open(null, { hidden: [gone(1)], canPublish: true, erased });
  assert.ok(said().includes('erasedField.many {"name":"Old","count":3}') && said().includes('erasedField.one {"name":"One","count":1}'));
  assert.ok(said().some((words) => /^erasedField\.by .*"who":"erasedField\.nobody"/.test(String(words))));
  await act(() => one('Button', ({ accessibilityLabel }) => accessibilityLabel === 'hiddenField.erase: Subtitle').onClick());
  const question = one('Modal', (props) => props.open && props.title.startsWith('hiddenField.erase.title'));
  assert.ok(said().some((words) => String(words).startsWith('hiddenField.holds.many {"count":2}')));
  await act(() => question.primaryAction.onAction());
  assert.match(asked.find(({ method }) => method === 'DELETE').path, /hidden-fields\/article\/f2\?records=2$/);
});

const remove = async (more, answer) => {
  await open('f1', { canPublish: true, ...more });
  api(answer);
  await act(() => one('Button', ({ children }) => children === 'customField.delete').onClick());
};
const question = () => all('Modal', ({ open: shown }) => shown)[0];
const choice = (value) => {
  let before = ['field', 'values'].indexOf(value);
  return given((props) => props.name === 'delete-field' && props.type === 'radio' && before-- === 0);
};
const deleted = () => asked.filter(({ method }) => method === 'DELETE').map(({ path }) => path.replace('/content/', ''));

test('deleting a field keeps its values unless somebody chooses otherwise', async () => {
  await remove({}, () => ({ deleted: true }));
  assert.deepEqual([choice('field').checked, choice('values').checked], [true, false]);
  await act(() => question().primaryAction.onAction());
  assert.deepEqual(deleted(), ['field-definitions/f1']);
  assert.ok(navigations.includes('push /store/shop/settings/custom_data/article/metafields'));
});

test('its values are destroyed only after a second question that names how many', async () => {
  const hidden = { ...gone(1), id: 'f1', name: 'Mood' };
  await remove({}, ({ method }) => (method === 'GET' ? [hidden] : { deleted: true }));
  await act(() => choice('values').onChange());
  await act(() => question().primaryAction.onAction());
  assert.deepEqual(deleted(), ['field-definitions/f1']);
  assert.match(question().title, /^hiddenField\.erase\.title/);
  assert.ok(said().some((words) => String(words).startsWith('hiddenField.holds.many {"count":2}')));
  await act(() => question().primaryAction.onAction());
  assert.deepEqual(deleted(), ['field-definitions/f1', 'hidden-fields/article/f1?records=2']);
});

test('when the number cannot be read nothing is erased, it is said, and trying again does not delete twice', async () => {
  let broken = true;
  await remove({}, ({ method }) => {
    if (method !== 'GET') return { deleted: true };
    if (broken) throw refuse(500, { reason: 'state.unexpected' });
    return [{ ...gone(1), id: 'f1' }];
  });
  await act(() => choice('values').onChange());
  await act(() => question().primaryAction.onAction());
  assert.ok(said().includes('state.unexpected'));
  broken = false;
  await act(() => question().primaryAction.onAction());
  assert.deepEqual(deleted(), ['field-definitions/f1']);
  assert.match(question().title, /^hiddenField\.erase\.title/);
});

test('whoever may not publish cannot choose to destroy what published content holds', async () => {
  await remove({ canPublish: false, fields: [{ ...field, onStorefront: false }], reaches: [{ id: 'f1', reach: 'live' }] }, () => ({ deleted: true }));
  assert.equal(choice('values').disabled, true);
});
