/**
 * Web · tests/rights-over.test.mjs
 * What an editor offers somebody for one record, and the sentence that says why.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';
import { contentRightsFrom, rightsOver } from '../lib/content-admin.ts';

const reader = contentRightsFrom(['content.read']);
const writer = contentRightsFrom(['content.read', 'content.manage']);
const editor = contentRightsFrom(['content.read', 'content.manage', 'content.publish']);

test('a writer edits a draft, and reads what is live, scheduled or always public', () => {
  assert.deepEqual(rightsOver(writer, 'draft'), writer);
  for (const reach of ['live', 'scheduled', 'always']) {
    assert.deepEqual(rightsOver(writer, reach), { manage: false, publish: false, locked: reach });
    assert.deepEqual(rightsOver(editor, reach), editor);
    // Nobody is told that publishing is missing when writing is.
    assert.deepEqual(rightsOver(reader, reach), reader);
  }
});

test('every reason is a sentence in both languages', () => {
  for (const reach of ['live', 'scheduled', 'always', 'file']) {
    const key = `content.live.${reach}`;
    assert.ok(en[key]?.endsWith('.') && fr[key]?.endsWith('.'), key);
    assert.notEqual(en[key], fr[key]);
  }
});
