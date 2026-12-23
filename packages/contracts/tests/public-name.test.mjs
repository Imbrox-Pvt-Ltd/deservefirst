/**
 * Contracts · tests/public-name.test.mjs
 * What may stand as somebody's name where strangers read it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { containsEmail, fullName, publicName } from '../dist/index.js';

test('a name with an address in it is no name', () => {
  for (const value of ['ada@acme.test', ' Ada <ada@acme.test> ', 'ada+blog@mail.acme.co.uk', '', '  ', null, undefined]) {
    assert.equal(publicName(value), null, String(value));
  }
  for (const value of ['Ada', 'Ada @ Acme', '@ada', 'José Ñandú', 'D. J. O’Hara']) {
    assert.equal(publicName(value), value);
    assert.equal(containsEmail(value), false, value);
  }
});

test('a person without a name has none, and no part of an address stands in', () => {
  assert.equal(fullName({ firstName: null, lastName: null, email: 'ada@acme.test' }), null);
  assert.equal(fullName({ firstName: 'ada@acme.test', lastName: null }), null);
  assert.equal(fullName({ firstName: ' Ada ', lastName: undefined }), 'Ada');
  assert.equal(fullName({ firstName: 'Ada', lastName: 'Lovelace' }), 'Ada Lovelace');
});
