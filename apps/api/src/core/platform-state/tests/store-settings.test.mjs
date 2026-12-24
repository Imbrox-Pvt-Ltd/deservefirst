/**
 * Core · platform-state/tests/store-settings.test.mjs
 * What a store is told about settings. The list below is a decision: a setting
 * declared anywhere, or a field added to a declaration, fails here until
 * somebody has decided that every member of a store may read it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

import { settingsForStore } from '../../../../dist/core/platform-state/index.js';

const DIST = new URL('../../../../dist/', import.meta.url);

const READABLE = {
  catalog: ['continueSellingWhenOutOfStock', 'defaultWeightUnit'],
  checkout: ['taxMode'],
  customers: ['defaultMarketingConsent', 'requireDoubleOptIn'],
  inventory: ['allowNegativeStock'],
  orders: ['quoteValidityDays', 'requestPrefix'],
};
const FIELDS = [
  'moduleId', 'key', 'label', 'description', 'group', 'section', 'kind', 'scope', 'defaultValue', 'options',
];

const declared = async () => {
  const files = readdirSync(DIST, { recursive: true }).filter((file) => file.endsWith('.manifest.js'));
  const manifests = new Map();
  for (const file of files) {
    for (const manifest of Object.values(await import(new URL(file, DIST)))) {
      if (manifest?.id && Array.isArray(manifest.entities ?? manifest.settings)) manifests.set(manifest.id, manifest);
    }
  }
  assert.ok(manifests.size > 10, `${manifests.size} manifests`);
  return [...manifests].flatMap(([moduleId, { settings = [] }]) => settings.map((item) => ({ moduleId, item })));
};

const every = (available) => Object.keys(READABLE).map((id) => ({ id, available, routes: [] }));

test('every declared setting has been decided on', async () => {
  const found = {};
  for (const { moduleId, item } of await declared()) (found[moduleId] ??= []).push(item.key);
  for (const keys of Object.values(found)) keys.sort();
  assert.deepEqual(found, READABLE);
});

test('a store reads the fields its screen draws, and nothing added later', async () => {
  const later = (await declared()).map(({ moduleId, item }) => ({ moduleId, item: { ...item, secret: 'x' } }));
  const shown = settingsForStore(later, every(true));
  assert.equal(shown.length, Object.values(READABLE).flat().length);
  for (const setting of shown) assert.deepEqual(Object.keys(setting), FIELDS);
});

test('a module the store does not have, and a setting that is not the store’s, are not named', () => {
  const setting = (key, scope) => ({ moduleId: 'orders', item: { key, scope } });
  assert.deepEqual(settingsForStore([setting('a', 'store')], every(false)), []);
  assert.deepEqual(settingsForStore([setting('a', 'store')], []), []);
  assert.deepEqual(
    settingsForStore([setting('a', 'store'), setting('b', 'organization')], every(true)).map(({ key }) => key),
    ['a'],
  );
});
