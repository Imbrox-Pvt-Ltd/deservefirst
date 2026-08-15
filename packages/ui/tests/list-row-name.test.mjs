/**
 * UI · tests/list-row-name.test.mjs
 * What a list row is called out loud.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { nameOfRow } from '../dist/templates/row-name.js';
import { EN } from '../dist/i18n/en.js';
import { FR } from '../dist/i18n/fr.js';

test('a title wins, then name, then handle, then email', () => {
  assert.equal(nameOfRow({ title: 'Blue shirt', name: 'x' }), 'Blue shirt');
  assert.equal(nameOfRow({ name: 'Acme Ltd' }), 'Acme Ltd');
  assert.equal(nameOfRow({ handle: 'blue-shirt' }), 'blue-shirt');
  assert.equal(nameOfRow({ email: 'a@b.test' }), 'a@b.test');
});

test('an unnamed row answers null — never the id, and never an English word', () => {
  /**
   * A UUID identifies the record perfectly and tells the person listening
   * nothing. Thirty rows of "Select item 6daa1017-…" is thirty controls that
   * cannot be told apart — so the fallback is the row's POSITION.
   *
   * This module no longer builds that fallback itself. It answered `row 4`
   * for two batches, which is an English word in a module with no translator,
   * announced verbatim to a French merchant (**B73-004**). `null` says "this
   * row has no name of its own" and leaves the wording to the render edge,
   * which is the only place that knows the locale.
   */
  const label = nameOfRow({ id: '6daa1017-6a16-410f-a39e-3941f1f0a51b' });
  assert.equal(label, null);
});

test('blank and non-string values are skipped', () => {
  assert.equal(nameOfRow({ title: '   ', name: 'Real name' }), 'Real name');
  assert.equal(nameOfRow({ title: 42, name: null }), null);
});

test('the position fallback is a key both catalogues answer', () => {
  /**
   * The other half of the same change: what `null` becomes is a catalogue
   * entry, in both languages, with the position as a value.
   */
  assert.equal(EN['kit.row.position'], 'row {position}');
  assert.match(FR['kit.row.position'], /\{position\}/);
  assert.notEqual(FR['kit.row.position'], EN['kit.row.position']);
});
