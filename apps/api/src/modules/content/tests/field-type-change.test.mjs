/**
 * Content · tests/field-type-change.test.mjs
 * Which stored values another kind of field can hold, and as what.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fieldTypeChanges, refitted, refittedValues } from '../../../../dist/modules/content/domain/index.js';

const field = (type, more = {}) => ({ key: 'f', name: 'F', type, required: false, description: null, ...more });
const fit = (from, to, value, more) => {
  const held = refitted({ from, to: field(to, more) }, value);
  return held === null ? 'no' : held.value;
};

test('a value fits another kind when nothing in it is lost or invented', () => {
  for (const [from, to, value, kept] of [
    ['single_line_text', 'multi_line_text', 'Two eggs', 'Two eggs'],
    ['multi_line_text', 'single_line_text', 'one\ntwo', 'no'],
    ['integer', 'decimal', 12, '12'],
    ['integer', 'single_line_text', 0, '0'],
    ['decimal', 'integer', '12', 12],
    ['decimal', 'integer', '12.5', 'no'],
    ['single_line_text', 'integer', ' 12 ', 12],
    ['single_line_text', 'integer', 'about 12', 'no'],
    ['single_line_text', 'color', '#ABC', '#aabbcc'],
    ['single_line_text', 'date', '2027-02-30', 'no'],
    ['single_line_text', 'url', 'javascript:alert(1)', 'no'],
    ['single_line_text', 'rich_text', 'a < b', 'no'],
    ['rich_text', 'multi_line_text', '<p>Hi</p>', 'no'],
    ['boolean', 'single_line_text', true, 'no'],
    ['date', 'date_time', '2027-02-03', 'no'],
    ['integer', 'list.decimal', 3, ['3']],
    ['list.integer', 'integer', [3], 3],
    ['list.integer', 'integer', [3, 4], 'no'],
    ['list.integer', 'integer', [], undefined],
    ['file_reference', 'list.file_reference', 'f1', ['f1']],
    ['file_reference', 'page_reference', 'f1', 'no'],
    ['page_reference', 'single_line_text', 'p1', 'no'],
    ['rich_text', 'integer', undefined, undefined],
  ]) {
    assert.deepEqual(fit(from, to, value), kept, `${from} to ${to}: ${JSON.stringify(value)}`);
  }
});

test('a rating takes a number on its scale, and other rules wait for the next save', () => {
  const scale = { rules: { min: '1', max: '5' } };
  assert.deepEqual(fit('integer', 'rating', 4, scale), { value: 4, scale_min: 1, scale_max: 5 });
  assert.equal(fit('integer', 'rating', 9, scale), 'no');
  assert.equal(fit('integer', 'decimal', 9, { rules: { max: '5' } }), '9');
});

test('only the fields whose kind moved are looked at, and every misfit is named', () => {
  const one = (key, type) => ({ ...field(type), key });
  const changes = fieldTypeChanges([one('a', 'integer'), one('b', 'single_line_text'), one('c', 'date')], [one('a', 'decimal'), one('b', 'integer'), one('c', 'date'), one('d', 'url')]);
  assert.deepEqual(changes.map(({ from, to }) => [to.key, from]), [['a', 'integer'], ['b', 'single_line_text']]);
  assert.deepEqual(refittedValues(changes, { a: 1, b: 'x', c: 'kept', hidden: 5 }), { values: { a: '1', b: 'x', c: 'kept', hidden: 5 }, misfits: ['b'] });
});
