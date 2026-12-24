/**
 * Web · tests/held-fields.test.mjs
 * A field that published content fills, seen by somebody who may not publish:
 * what is fixed says so before it is touched, and the rest stays theirs.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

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
  const save = () => one('Button', ({ children }) => children === 'kit.save').disabled;
  await act(() => named('TextField', 'customField.name').onChange('Subtitle'));
  assert.equal(save(), true);
  assert.ok(said().includes('customField.held.back'));
  await act(() => named('Checkbox', 'customField.onStorefront').onChange(false));
  assert.equal(save(), false);
  await act(() => named('Checkbox', 'customField.onStorefront').onChange(true));
  await act(() => named('TextField', 'customField.name').onChange('Subtitles'));
  assert.equal(save(), false);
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
