/**
 * Core · http/tests/large-bodies.test.mjs
 * Who gets a place for a large body, and who loses it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { LargeBodies, endIfTooSlow, largeBodyWeight } from '../../../../dist/core/http/large-bodies.js';

const refusal = (run) => {
  try {
    run();
    return 200;
  } catch (error) {
    return error.status;
  }
};
const MB = 1024 * 1024;

test('an account has four places and a store six, and each is given back once', () => {
  const bodies = new LargeBodies();
  const leave = [1, 2, 3, 4].map(() => bodies.enter({ account: 'a', store: 's' }));
  assert.equal(refusal(() => bodies.enter({ account: 'a', store: 's' })), 429);
  bodies.enter({ account: 'b', store: 's' });
  bodies.enter({ account: 'b', store: 's' });
  assert.equal(refusal(() => bodies.enter({ account: 'c', store: 's' })), 429);
  leave[0]();
  leave[0]();
  bodies.enter({ account: 'c', store: 's' });
  assert.equal(refusal(() => bodies.enter({ account: 'c', store: 's' })), 429);
});

test('two stores cannot shut out a third', () => {
  const bodies = new LargeBodies();
  for (const store of ['one', 'two']) for (let i = 0; i < 6; i += 1) bodies.enter({ account: `${store}${i >> 1}`, store });
  // The four kept back: one each for a store with nothing under way, never a second.
  for (const store of ['three', 'four', 'five', 'six']) {
    bodies.enter({ account: store, store });
    assert.equal(refusal(() => bodies.enter({ account: store, store })), 503);
  }
  assert.equal(refusal(() => bodies.enter({ account: 'seven', store: 'seven' })), 503);
});

test('a body counts for what it costs to hold', () => {
  const upload = { path: '/files', bodyLimit: 28 * MB };
  const weight = (length, route = upload) => largeBodyWeight(route, length === null ? {} : { 'content-length': String(length) });
  assert.deepEqual([1000, 3 * MB, 10 * MB, 28 * MB, null].map((length) => weight(length)), [0, 1, 2, 4, 4]);
  assert.equal(weight(10, { path: '/uploads', streams: true }), 1);
  assert.equal(weight(10, { path: '/editor/themes', streams: true }), 4);
});

test('a silent sender and a crawling one are ended, an ordinary one is not', async () => {
  const rules = { silentMs: 60, overMs: 120, bytesPerSecond: 10_000, everyMs: 10 };
  const ended = (bytesEvery10ms) =>
    new Promise((resolve) => {
      const request = Object.assign(new EventEmitter(), { complete: false, destroyed: false, socket: { bytesRead: 0 } });
      const sending = setInterval(() => { request.socket.bytesRead += bytesEvery10ms; }, 10);
      const settle = (answer) => { clearInterval(sending); request.complete = true; resolve(answer); };
      request.destroy = () => settle(true);
      endIfTooSlow(request, rules);
      setTimeout(() => settle(false), 500);
    });
  assert.deepEqual(await Promise.all([ended(0), ended(10), ended(1000)]), [true, true, false]);
});
