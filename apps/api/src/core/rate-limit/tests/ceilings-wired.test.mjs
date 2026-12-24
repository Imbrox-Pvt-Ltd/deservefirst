/**
 * Core · rate-limit/tests/ceilings-wired.test.mjs
 * The declared buckets are read by the transport, not only by this folder.
 *
 * B82-041 and B82-042 were the same defect twice: `rateLimitBuckets` named
 * five ceilings and production called none of them. A unit test of the token
 * bucket stays green when `main.ts` never asks. This file reads the transport
 * and fails by name if a ceiling is declared and not enforced.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const main = readFileSync(fileURLToPath(new URL('../../../../src/main.ts', import.meta.url)), 'utf8');

const MUST_ENFORCE = [
  ['authPerIp', 'rateLimitBuckets.authPerIp'],
  ['authPerAccount', 'rateLimitBuckets.authPerAccount'],
  ['passwordAgain', 'rateLimitBuckets.passwordAgain'],
  ['adminApi', 'rateLimitBuckets.adminApi'],
  ['storefrontApi', 'rateLimitBuckets.storefrontApi'],
  ['storefrontSearch', 'rateLimitBuckets.storefrontSearch'],
  ['largeBody', 'rateLimitBuckets.largeBody'],
  ['graphqlCost', 'rateLimitBuckets.graphqlCost'],
];

for (const [name, needle] of MUST_ENFORCE) {
  test(`main.ts enforces rateLimitBuckets.${name}`, () => {
    assert.ok(
      main.includes(needle),
      `${needle} is declared and main.ts never reads it — the B82-042 shape`,
    );
  });
}

test('login still charges authPerIp before the attempt and refunds a success', () => {
  assert.match(main, /enforce\(loginBucket, rateLimitBuckets\.authPerIp\)/);
  assert.match(main, /refund\(loginBucket, rateLimitBuckets\.authPerIp\)/);
});

test('login charges authPerAccount when a password is presented, and refunds a success', () => {
  assert.match(main, /enforce\(accountBucket, rateLimitBuckets\.authPerAccount\)/);
  assert.match(main, /refund\(accountBucket, rateLimitBuckets\.authPerAccount\)/);
});

test('GraphQL cost is computed from the document, not charged as 1', () => {
  assert.match(main, /queryCost\(/);
  assert.match(main, /enforceQueryCost\(/);
  assert.match(main, /rateLimitBuckets\.graphqlCost/);
});

test('storefrontApi is keyed per source address, not per store', () => {
  assert.match(main, /storefront:ip:/);
  assert.match(main, /storefront:search:\$\{address\}/);
  assert.doesNotMatch(
    main,
    /storefront:store:/,
    'a per-store storefront key lets a caller burn a named shop by sending its Host',
  );
});
