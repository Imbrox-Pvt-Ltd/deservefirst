/**
 * Files · tests/drawing-line.test.mjs
 * One drawing at a time, stores in turn, and nobody waits for ever.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { DrawingLine } from '../../../../dist/modules/files/application/index.js';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('one at a time, and stores take turns', async () => {
  const line = new DrawingLine();
  const order = [];
  let under = 0;
  const clean = (store) => line.run(store, async () => {
    under += 1;
    assert.equal(under, 1);
    order.push(store);
    await pause(2);
    under -= 1;
  });
  await Promise.all(['big', 'big', 'big', 'big', 'small', 'big', 'other', 'small'].map(clean));
  assert.deepEqual(order, ['big', 'small', 'other', 'big', 'small', 'big', 'big', 'big']);
  await clean('later');
});

test('a wait that is too long, and a line that is too long, are refused with "try again"', async () => {
  const line = new DrawingLine(20, 2);
  const first = line.run('a', () => pause(60));
  const waits = [line.run('b', async () => 1), line.run('c', async () => 1)];
  await assert.rejects(line.run('d', async () => 1), { status: 503 });
  for (const wait of waits) await assert.rejects(wait, { status: 503, retryAfterSeconds: 5 });
  await first;
  assert.equal(await line.run('b', async () => 'free again'), 'free again');
});

test('work that fails gives the turn on', async () => {
  const line = new DrawingLine();
  await assert.rejects(line.run('a', () => Promise.reject(new Error('no'))), /no/);
  assert.equal(await line.run('a', async () => 1), 1);
});
