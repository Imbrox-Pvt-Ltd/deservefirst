/**
 * Content · tests/translation-conflict.test.mjs
 * Two people translating one text: the second is told, and nothing is lost.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { readTranslations, writeTranslations } from '../../../../dist/core/entity-toolkit/index.js';

function subject() {
  const words = {};
  return {
    words,
    entity: 'pages', fields: ['title', 'body'], source: () => 'x', storeLocales: async () => ['en', 'fr'],
    port: {
      forOwner: async () => ({ ...words }),
      save: async (_id, _locale, field, value) => { words[field] = { value, outdated: false }; },
      clear: async (_id, _locale, field) => { delete words[field]; },
      markOutdated: async () => {},
    },
  };
}
const seen = async (from) =>
  Object.fromEntries((await readTranslations(from, 'p', 'fr')).entries.map(({ field, revision }) => [field, revision]));
const texts = ({ words }) => Object.fromEntries(Object.entries(words).map(([field, { value }]) => [field, value]));

test('a text somebody else changed is refused, and none of the save is kept', async () => {
  const page = subject();
  const [ann, ben] = [await seen(page), await seen(page)];
  await writeTranslations(page, 'p', 'fr', { title: 'Ann' }, ann);
  await assert.rejects(writeTranslations(page, 'p', 'fr', { body: 'Ben', title: 'Ben' }, ben), (error) =>
    error.status === 409 && error.code === 'conflict' && error.reason === 'translation.stale' && error.pointer === 'title');
  assert.deepEqual(texts(page), { title: 'Ann' });

  // Another field, the same words, or having read the new text: no quarrel.
  await writeTranslations(page, 'p', 'fr', { body: 'Ben', title: 'Ann' }, ben);
  await writeTranslations(page, 'p', 'fr', { title: 'Ben' }, await seen(page));
  assert.deepEqual(texts(page), { title: 'Ben', body: 'Ben' });
  // A caller that does not say what it read is not checked.
  await writeTranslations(page, 'p', 'fr', { title: '' });
  assert.deepEqual(texts(page), { body: 'Ben' });
});

test('a title is held to the length of the title it replaces', async () => {
  const page = subject();
  await assert.rejects(writeTranslations(page, 'p', 'fr', { body: 'b', title: 'é'.repeat(256) }), (error) =>
    error.reason === 'error.tooLong' && error.params.max === 255 && error.pointer === 'title');
  assert.deepEqual(texts(page), {});
});

test('a text left as it was read is not a change, whoever changed it meanwhile', async () => {
  const page = subject();
  await writeTranslations(page, 'p', 'fr', { title: 'Old', body: 'b' });
  const ben = await seen(page);
  await writeTranslations(page, 'p', 'fr', { title: 'Ann' }, await seen(page));
  await writeTranslations(page, 'p', 'fr', { title: 'Old', body: 'Ben' }, ben);
  assert.deepEqual(texts(page), { title: 'Ann', body: 'Ben' });
});
