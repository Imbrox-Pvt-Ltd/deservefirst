/**
 * apps/api · tests/named-write.test.mjs
 * The database has the last word on whether an address is free.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { writeNamed } from '../dist/core/entity-toolkit/index.js';

const duplicate = (code) => Object.assign(new Error('taken'), { code });

test('an address the database refuses gets a number', async () => {
  for (const code of ['ER_DUP_ENTRY', '23505']) {
    const held = new Set(['か', 'が-2']);
    const saved = await writeNamed({ base: 'が', taken: new Set() }, async (handle) => {
      if (handle === 'が' || held.has(handle)) throw duplicate(code);
      return handle;
    });
    assert.equal(saved, 'が-3');
  }
});

test('any other failure is told at once, and a refusal that never ends stops', async () => {
  let tries = 0;
  await assert.rejects(writeNamed({ base: 'a', taken: new Set() }, async () => { tries += 1; throw new Error('gone'); }), /gone/);
  assert.equal(tries, 1);
  tries = 0;
  await assert.rejects(writeNamed({ base: 'a', taken: new Set() }, async () => { tries += 1; throw duplicate('23505'); }), /taken/);
  assert.ok(tries < 30);
});
