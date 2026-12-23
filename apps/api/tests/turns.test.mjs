/**
 * apps/api · tests/turns.test.mjs
 * Long checking stops for whoever is waiting, and short checking does not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { inTurns } from '../dist/core/entity-toolkit/index.js';
import { checkedEntryValues } from '../dist/modules/content/domain/index.js';

const work = (ms) => { for (const until = performance.now() + ms; performance.now() < until;); };

test('others get in between the steps of long work', async () => {
  let others = 0;
  const other = setInterval(() => { others += 1; }, 1);
  const turn = inTurns();
  for (let step = 0; step < 10; step += 1) { await turn(); work(30); }
  clearInterval(other);
  assert.ok(others >= 5, `${others} got in`);
});

test('short work is done in one go', async () => {
  let others = 0;
  setImmediate(() => { others += 1; });
  const turn = inTurns();
  for (let step = 0; step < 10; step += 1) await turn();
  assert.equal(others, 0);
});

test('checking an entry of many long texts lets others in', async () => {
  const fields = Array.from({ length: 30 }, (_, at) => ({ key: `f${at}`, name: `F${at}`, type: 'rich_text', required: false, description: null }));
  const long = `<p>${'<b>ab</b> &amp; <i>cd</i> '.repeat(2_000)}</p>`;
  let others = 0;
  const other = setInterval(() => { others += 1; }, 1);
  await checkedEntryValues({ type: 't', fields }, Object.fromEntries(fields.map(({ key }) => [key, long])));
  clearInterval(other);
  assert.ok(others >= 2, `${others} got in`);
});
