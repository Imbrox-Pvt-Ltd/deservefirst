/**
 * Web · tests/session-read.test.mjs
 * Only a 401 is "signed out". A busy or broken API is not.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readSession } from '../lib/stores.ts';

const refused = (status) => async () => {
  throw Object.assign(new Error('refused'), status ? { status } : {});
};

test('a 401, or an empty answer, means signed out', async () => {
  assert.deepEqual(await readSession(refused(401)), { kind: 'signedOut' });
  assert.deepEqual(await readSession(async () => null), { kind: 'signedOut' });
});

test('any other failure is a failure, never a sign-in', async () => {
  for (const status of [403, 429, 500, 503, undefined]) {
    assert.equal((await readSession(refused(status))).kind, 'failed', String(status));
  }
});

test('a session is handed on whole', async () => {
  const session = { userId: 'u', storeId: null, permissions: [], stores: [] };
  assert.deepEqual(await readSession(async () => session), { kind: 'session', session });
});
