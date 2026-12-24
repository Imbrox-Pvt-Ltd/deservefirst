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
    assert.equal((await readSession(refused(status), async () => {})).kind, 'failed', String(status));
  }
});

test('a session is handed on whole', async () => {
  const session = { userId: 'u', storeId: null, permissions: [], stores: [] };
  assert.deepEqual(await readSession(async () => session), { kind: 'session', session });
});

test('a busy moment is waited out quietly, each time as a new question', async () => {
  const session = { userId: 'u', storeId: null, permissions: [], stores: [] };
  const signals = [];
  const waited = [];
  const ask = async (signal) => {
    signals.push(signal);
    if (signals.length === 1) throw Object.assign(new Error('often'), { status: 429 });
    if (signals.length === 2) throw Object.assign(new Error('busy'), { status: 503 });
    if (signals.length === 3) throw new TypeError('fetch failed');
    return session;
  };
  assert.deepEqual(await readSession(ask, async (ms) => void waited.push(ms)), { kind: 'session', session });
  assert.equal(waited.length, 3);
  assert.equal(new Set(signals.slice(1)).size, 3, 'or the same question is answered from memory');
});

test('an answer is never asked for twice, and no answer is not asked for ever', async () => {
  for (const [status, times] of [[401, 1], [403, 1], [500, 1], [429, 4], [503, 4], [undefined, 4]]) {
    let asked = 0;
    await readSession(async () => { asked += 1; return refused(status)(); }, async () => {});
    assert.equal(asked, times, String(status));
  }
});
