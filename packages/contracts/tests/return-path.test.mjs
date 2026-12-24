/**
 * Contracts · tests/return-path.test.mjs
 * Where somebody may be sent after signing in: here, and nowhere else.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { safeReturnPath } from '../dist/index.js';

test('a path on this site is kept as it came', () => {
  for (const path of ['/', '/store/acme/products', '/store/acme/products?tab=media&q=a%26b#top', '/a/../b', '/a//b', '/caf%C3%A9']) {
    assert.equal(safeReturnPath(path), path);
  }
  assert.equal(safeReturnPath('%2Fstore%2Facme'), '/store/acme', 'encoded as a whole');
});

test('nothing a browser could read as another site', () => {
  for (const hostile of [
    'https://evil.example',
    'javascript:alert(1)',
    'store/acme',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/%09/evil.example',
    '/%0a/evil.example',
    '/%2Fevil.example',
    '/%5Cevil.example',
    '/..//evil.example',
    '/.//evil.example',
    '/%2e%2e//evil.example',
    '%2F%2Fevil.example',
    '%2F%09%2Fevil.example',
    '/path\nSet-Cookie: x=y',
    '/path%0d%0aSet-Cookie: x=y',
    '/%E0%A4%A',
    '',
    null,
    undefined,
  ]) {
    assert.equal(safeReturnPath(hostile), null, JSON.stringify(hostile));
  }
});
