/**
 * Core · tests/private-address.test.mjs
 * Which addresses this platform refuses to connect to (**B47-002**).
 *
 * Exhaustive on purpose. This is the decision the whole remote-image fetch
 * rests on, it is pure, and a missed range is a request-forgery hole rather
 * than a bug — so the ranges are enumerated with their boundaries rather than
 * sampled.
 *
 * The public addresses at the end matter as much as the private ones: a check
 * that refuses everything is not a security control, it is a broken feature,
 * and the first merchant with an image on a CDN would find out.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { blockedAddressReason } from '../../../dist/core/net/index.js';

const blocked = (address, family = 4) => blockedAddressReason(address, family);

test('loopback, in both families and every spelling', () => {
  assert.equal(blocked('127.0.0.1'), 'loopback');
  assert.equal(blocked('127.255.255.254'), 'loopback', 'the whole /8, not just .0.0.1');
  assert.equal(blocked('::1', 6), 'loopback');
  assert.equal(blocked('::ffff:127.0.0.1', 6), 'loopback', 'v4-mapped, dotted');
  assert.equal(blocked('::ffff:7f00:1', 6), 'loopback', 'v4-mapped, hex — what new URL() produces');
  assert.equal(blocked('::7f00:1', 6), 'loopback', 'the deprecated v4-compatible form');
});

test('the cloud metadata address is its own answer', () => {
  /** It returns credentials. Naming it separately is what lets the refusal say so. */
  assert.equal(blocked('169.254.169.254'), 'cloud-metadata');
  assert.equal(blocked('169.254.0.1'), 'link-local', 'the rest of the range is still refused');
});

test('the private ranges, at their edges', () => {
  assert.equal(blocked('10.0.0.0'), 'private');
  assert.equal(blocked('10.255.255.255'), 'private');
  assert.equal(blocked('172.15.255.255'), null, 'just below 172.16 is public');
  assert.equal(blocked('172.16.0.0'), 'private');
  assert.equal(blocked('172.31.255.255'), 'private');
  assert.equal(blocked('172.32.0.0'), null, 'just above 172.31 is public');
  assert.equal(blocked('192.168.0.0'), 'private');
  assert.equal(blocked('192.169.0.1'), null, 'a near-miss of 192.168 is public');
  assert.equal(blocked('100.64.0.1'), 'private', 'carrier-grade NAT is internal in practice');
  assert.equal(blocked('100.128.0.1'), null);
});

test('IPv6 private and link-local space', () => {
  assert.equal(blocked('fd00::1', 6), 'private', 'unique local');
  assert.equal(blocked('fc00::1', 6), 'private');
  assert.equal(blocked('fe80::1', 6), 'link-local');
  assert.equal(blocked('ff02::1', 6), 'multicast');
  assert.equal(blocked('2001:4860:4860::8888', 6), null, "Google's public resolver is public");
});

test('the unspecified address and broadcast', () => {
  assert.equal(blocked('0.0.0.0'), 'unspecified');
  assert.equal(blocked('::', 6), 'unspecified');
  assert.equal(blocked('255.255.255.255'), 'reserved');
  assert.equal(blocked('224.0.0.1'), 'multicast');
});

test('something that is not an address at all is refused', () => {
  /**
   * The safe answer to "I cannot tell what this is" is no. Returning null —
   * "not blocked" — for an unparseable value would make every future parsing
   * surprise an open door.
   */
  assert.equal(blocked('not-an-address'), 'reserved');
  assert.equal(blocked('999.1.1.1'), 'reserved');
  assert.equal(blocked('10.0.0'), 'reserved');
});

test('ordinary public addresses are NOT blocked', () => {
  /**
   * The half that stops this being a broken feature rather than a control. A
   * merchant's images live on a CDN, and refusing everything would be a
   * security control that also refuses the product.
   */
  for (const address of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '151.101.1.140', '203.0.114.1']) {
    assert.equal(blocked(address), null, address);
  }
});

test('IPv6 is read as numbers, so no spelling of an address gets past', () => {
  const six = (address) => blockedAddressReason(address, 6);
  for (const [address, reason] of [
    ['0:0:0:0:0:0:0:1', 'loopback'], ['0:0:0:0:0:ffff:127.0.0.1', 'loopback'], ['::ffff:0:7f00:1', 'loopback'],
    ['::127.0.0.1', 'loopback'], ['64:ff9b::10.0.0.1', 'private'], ['2002:c0a8:101::1', 'private'],
    ['fe80::1%en0', 'link-local'], ['fec0::1', 'private'], ['2001:db8::1', 'reserved'], ['2001::1', 'reserved'],
    ['100::1', 'reserved'], ['not-an-address', 'reserved'],
  ]) {
    assert.equal(six(address), reason, address);
  }
  for (const address of ['2606:4700:4700::1111', '2001:4860:4860::8888', '64:ff9b::808:808', '::ffff:8.8.8.8']) {
    assert.equal(six(address), null, address);
  }
  assert.equal(blockedAddressReason('168.63.129.16', 4), 'cloud-metadata');
});
