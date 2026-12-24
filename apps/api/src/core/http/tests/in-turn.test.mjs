/**
 * Core · http/tests/in-turn.test.mjs
 * Work that arrives together is spread out, and a failure stops nobody.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { inTurn } from '../../../../dist/core/http/in-turn.js';

const busy = (ms) => {
  for (const until = performance.now() + ms; performance.now() < until;);
  return ms;
};

test('ten pieces of work never hold others for more than one of them', async () => {
  let longest = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  }, 1);
  const done = await Promise.all(Array.from({ length: 10 }, () => inTurn(() => busy(30))));
  clearInterval(timer);
  assert.equal(done.length, 10);
  assert.ok(longest < 150, `held for ${Math.round(longest)} ms`);
});

test('one that fails says so, and the next still goes', async () => {
  const failed = inTurn(() => { throw new Error('no'); });
  const next = inTurn(() => 'yes');
  await assert.rejects(failed, /no/);
  assert.equal(await next, 'yes');
});
