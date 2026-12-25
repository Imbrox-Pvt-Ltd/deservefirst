/**
 * Web · tests/own-requests.test.mjs
 * What another website cannot make a signed-in browser do here.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.WEB_PUBLIC_URL = 'https://admin.example.com';
const { verdictOn } = await import('../lib/own-requests.ts');

const ask = (method, pathname, headers = {}) => verdictOn({ method, pathname, headers: new Headers(headers) });

test('an action posted from a store page is refused', () => {
  assert.equal(ask('POST', '/lookup', { origin: 'https://shop.example.com', 'sec-fetch-site': 'same-site' }), 'refused');
  assert.equal(ask('POST', '/lookup', { origin: 'null' }), 'refused');
  // What the request says about its own address changes nothing.
  assert.equal(
    ask('POST', '/lookup', { origin: 'http://shop.test', host: 'shop.test', 'x-forwarded-host': 'shop.test' }),
    'refused',
  );
});

test('the admin works at its configured address, and at any other over HTTPS', () => {
  assert.equal(ask('POST', '/lookup', { origin: 'https://admin.example.com' }), 'allowed');
  assert.equal(ask('POST', '/lookup', { origin: 'http://localhost:5200', 'sec-fetch-site': 'same-origin' }), 'allowed');
});

test('only the admin signs somebody out, and only a visit opens a store', () => {
  for (const site of ['same-site', 'cross-site']) {
    assert.equal(ask('GET', '/logout', { 'sec-fetch-site': site, 'sec-fetch-dest': 'image' }), 'home');
    for (const door of ['/enter/acme', '/dashboard/o1/stores/s1/login']) {
      assert.equal(ask('GET', door, { 'sec-fetch-site': site, 'sec-fetch-dest': 'empty' }), 'refused');
      assert.equal(ask('GET', door, { 'sec-fetch-site': site, 'sec-fetch-dest': 'document' }), 'allowed');
    }
  }
  for (const site of ['same-origin', 'none']) {
    assert.equal(ask('GET', '/logout', { 'sec-fetch-site': site }), 'allowed');
    assert.equal(ask('GET', '/enter/acme', { 'sec-fetch-site': site }), 'allowed');
  }
});
