/**
 * UI · tests/list-row-name.test.mjs
 * What a list row is called out loud.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { nameOfRow } from '../dist/templates/row-name.js';

test('a title wins, then name, then handle, then email', () => {
  assert.equal(nameOfRow({ title: 'Blue shirt', name: 'x' }, 0), 'Blue shirt');
  assert.equal(nameOfRow({ name: 'Acme Ltd' }, 0), 'Acme Ltd');
  assert.equal(nameOfRow({ handle: 'blue-shirt' }, 0), 'blue-shirt');
  assert.equal(nameOfRow({ email: 'a@b.test' }, 0), 'a@b.test');
});

test('the fallback is the position, never the id', () => {
  /**
   * A UUID identifies the record perfectly and tells the person listening
   * nothing. Thirty rows of "Select item 6daa1017-…" is thirty controls that
   * cannot be told apart.
   */
  const label = nameOfRow({ id: '6daa1017-6a16-410f-a39e-3941f1f0a51b' }, 3);
  assert.equal(label, 'row 4');
  assert.ok(!label.includes('6daa1017'));
});

test('blank and non-string values are skipped', () => {
  assert.equal(nameOfRow({ title: '   ', name: 'Real name' }, 0), 'Real name');
  assert.equal(nameOfRow({ title: 42, name: null }, 0), 'row 1');
});
