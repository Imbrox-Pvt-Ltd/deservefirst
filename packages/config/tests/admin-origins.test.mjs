/**
 * Config · tests/admin-origins.test.mjs
 * A page that is not ours cannot write as the person looking at it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { adminOrigins, isOwnWrite } from '../dist/index.js';

const origins = adminOrigins({ WEB_PUBLIC_URL: 'https://admin.example.com/some/path', DF_ADMIN_ORIGIN: 'not an address' });
const write = (over) => isOwnWrite({ method: 'POST', origin: null, fetchSite: null, ...over }, origins);

test('the configured admin may write, and its neighbours may not', () => {
  assert.equal(write({ origin: 'https://admin.example.com' }), true);
  for (const origin of [
    'https://shop.example.com', 'https://example.com', 'http://admin.example.com',
    'https://admin.example.com:8443', 'https://admin.example.com.evil.test', 'null',
  ]) {
    assert.equal(write({ origin, fetchSite: 'same-site' }), false, origin);
  }
});

test('without an Origin, only what no other page could have sent is accepted', () => {
  assert.equal(write({}), true, 'a server');
  assert.equal(write({ fetchSite: 'same-origin' }), true);
  for (const fetchSite of ['same-site', 'cross-site']) assert.equal(write({ fetchSite }), false);
});

test('every method that writes is covered, and reading is not', () => {
  const origin = 'https://shop.example.com';
  for (const method of ['POST', 'put', 'PATCH', 'DELETE']) assert.equal(write({ method, origin }), false);
  for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.equal(write({ method, origin }), true);
});
