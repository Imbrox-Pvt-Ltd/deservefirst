/**
 * Config · tests/trusted-proxies.test.mjs
 * Forwarded headers count from a proxy we named, and from nobody else.
 * Layer: config (tests).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { trustedProxies, visitorOf } from '../dist/trusted-proxies.js';

const FORGED = { 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' };
const seen = (setting, peer, headers) => visitorOf(peer, headers, trustedProxies({ TRUSTED_PROXIES: setting }));

test('with nothing set, forwarded headers change nothing', () => {
  for (const setting of [undefined, '', ' , ']) {
    assert.deepEqual(seen(setting, '127.0.0.1', FORGED), { address: '127.0.0.1', scheme: null });
  }
});

test('a peer that is not a named proxy is not believed', () => {
  assert.deepEqual(seen('10.0.0.0/8', '198.51.100.4', FORGED), { address: '198.51.100.4', scheme: null });
});

test('a named proxy is, by address or range, in either family', () => {
  for (const [setting, peer] of [
    ['127.0.0.1', '127.0.0.1'], ['127.0.0.1', '::ffff:127.0.0.1'], ['10.0.0.0/8', '10.4.5.6'],
    ['::1', '::1'], ['fd00::/8', 'fd12::1'], ['10.0.0.1, 127.0.0.1', '127.0.0.1'],
  ]) {
    assert.deepEqual(seen(setting, peer, FORGED), { address: '203.0.113.9', scheme: 'https' }, setting);
  }
});

test('what the visitor wrote before the proxy added their address is ignored', () => {
  const chain = { 'x-forwarded-for': '1.1.1.1, 127.0.0.1, 203.0.113.9, 10.0.0.2' };
  assert.equal(seen('127.0.0.1,10.0.0.0/8', '127.0.0.1', chain).address, '203.0.113.9');
  assert.equal(seen('127.0.0.1', '127.0.0.1', { 'x-forwarded-for': '1.1.1.1, rubbish' }).address, '127.0.0.1');
  assert.equal(seen('127.0.0.1', '127.0.0.1', { 'x-forwarded-proto': 'https, http' }).scheme, 'http');
});

test('a mistake in the setting stops the start', () => {
  for (const wrong of ['1', 'true', '*', 'proxy.local', '10.0.0.0/33', '10.0.0.0/', '0.0.0.0/0', '::/0', '10.0.0.1/8/8']) {
    assert.throws(() => trustedProxies({ TRUSTED_PROXIES: wrong }), /TRUSTED_PROXIES has/, wrong);
  }
});
