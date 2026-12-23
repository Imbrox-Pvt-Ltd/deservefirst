/**
 * Config · tests/public-contact.test.mjs
 * A stranger is given the operator's own addresses, or none.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { publicContact, storeAddress } from '../dist/index.js';

test('nothing set means no link, not an example of one', () => {
  assert.deepEqual(publicContact({}), { site: null, support: null });
  assert.deepEqual(publicContact({ DF_PUBLIC_SITE_URL: ' ', DF_SUPPORT_EMAIL: '' }), { site: null, support: null });
});

test('what the operator set is what is shown', () => {
  assert.deepEqual(publicContact({ DF_PUBLIC_SITE_URL: 'https://notes.test/', DF_SUPPORT_EMAIL: ' help@notes.test ' }), {
    site: 'https://notes.test',
    support: 'help@notes.test',
  });
});

test('what cannot be a link is left out', () => {
  for (const site of ['notes.test', 'javascript:alert(1)', 'https://anything.example', 'https://']) {
    assert.equal(publicContact({ DF_PUBLIC_SITE_URL: site }).site, null, site);
  }
  for (const support of ['help', '@notes.test', 'a@b@c.test', 'a b@c.test', 'help@anything.example', '"><b>@c.test']) {
    assert.equal(publicContact({ DF_SUPPORT_EMAIL: support }).support, null, support);
  }
});

test('a store’s address follows the configured host, and is never the example', () => {
  assert.equal(storeAddress('journal', { DF_STOREFRONT_HOST: 'Shops.test' }), 'journal.shops.test');
  assert.equal(storeAddress('journal', { DF_STOREFRONT_HOST: 'localhost', DF_STOREFRONT_PORT: '6107' }), 'journal.localhost:6107');
  assert.equal(storeAddress('journal', {}), null);
});
