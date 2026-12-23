/**
 * Content · tests/field-index.test.mjs
 * What a field's value becomes in the index, and when an index is another one.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { comparable, foldText, planOf, referencesOf, uniqueDigest, valuesOf } from '../../../../dist/modules/content/domain/index.js';

const field = (type, more = {}) => ({
  fieldKey: 'k', source: 's', token: 'values.k', name: 'K', type, filterable: true, uniqueValues: false, ...more,
});
const kept = (type, value, more) =>
  valuesOf(field(type, more), value).map(({ position, text, number, date }) => [position, text ?? number ?? date?.toISOString() ?? null]);

test('text is found without its capitals, accents, extra spaces and quotes', () => {
  assert.equal(foldText('  Crème   BRÛLÉE '), 'creme brulee');
  assert.equal(foldText('the "best" cake'), 'the best cake');
  assert.equal([...foldText('é'.repeat(400))].length, 255);
  assert.equal(comparable('single_line_text', 'Crème "Brûlée"'), foldText('creme brulee'));
});

test('each kind is kept in the column its order needs, and nothing as a row that says so', () => {
  assert.deepEqual(kept('single_line_text', 'Déjà'), [[0, 'deja']]);
  assert.deepEqual(kept('integer', 7).map(([, value]) => Number(value)), [7]);
  assert.deepEqual(kept('date', '2026-02-03'), [[0, '2026-02-03T00:00:00.000Z']]);
  assert.deepEqual(kept('list.single_line_text', ['a', 'B', 'A']).map(([, value]) => value), ['a', 'b']);
  for (const [type, empty] of [['single_line_text', ''], ['integer', null], ['date', undefined], ['list.integer', []], ['integer', 'not a number']]) {
    assert.deepEqual(kept(type, empty), [[0, null]], type);
  }
  assert.deepEqual(kept('single_line_text', 'x', { filterable: false }), []);
  assert.equal(comparable('integer', 'many'), null);
});

test('a value meant to be unique is compared exactly', () => {
  const digest = (value) => valuesOf(field('single_line_text', { filterable: false, uniqueValues: true }), value)[0]?.unique ?? null;
  assert.equal(digest('SKU-1'), uniqueDigest('SKU-1'));
  assert.notEqual(digest('SKU-1'), digest('sku-1'));
  assert.equal(digest('e\u0301'), digest('\u00e9'));
  assert.equal(digest(''), null);
});

test('what a field points at is kept whether or not it can be filtered by', () => {
  const at = (type, value) => referencesOf(field(type, { filterable: false }), value).map(({ targetKind, targetId }) => [targetKind, targetId]);
  assert.deepEqual(at('file_reference', 'f1'), [['file', 'f1']]);
  assert.deepEqual(at('list.metaobject_reference', ['e1', 'e2', 'e1']), [['entry', 'e1'], ['entry', 'e2']]);
  assert.deepEqual(at('single_line_text', 'f1'), []);
});

test('an index is another one when a field, a switch or the name of entries changes, and not for a label', () => {
  const fields = [field('integer')];
  const plan = planOf(fields, 'name');
  assert.equal(planOf([{ ...fields[0], name: 'Renamed' }], 'name'), plan);
  for (const other of [planOf([field('decimal')], 'name'), planOf([field('integer', { uniqueValues: true })], 'name'), planOf([], 'name'), planOf(fields, 'other')]) {
    assert.notEqual(other, plan);
  }
});
