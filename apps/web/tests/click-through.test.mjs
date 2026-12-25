/**
 * Web · tests/click-through.test.mjs
 * What a round of clicking through the admin found, so that it stays found.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { source } from './mount.mjs';

const { sameScreenIn } = source('lib/same-screen.ts');
const { historyWords } = source('lib/history-words.ts');

test('another store opens on the same screen, and from a record on its list', () => {
  const to = (path, query) => sameScreenIn(`/store/us${path}`, 'us', 'in', query);
  assert.equal(to(''), '/store/in');
  assert.equal(to('/content/articles', 'query=status%3Adraft'), '/store/in/content/articles?query=status%3Adraft');
  assert.equal(to('/content/articles/0a1b', 'tab=2'), '/store/in/content/articles');
  assert.equal(to('/content/articles/new'), '/store/in/content/articles/new');
  assert.equal(to('/content/metaobjects/entries/recipe/0a1b'), '/store/in/content/metaobjects');
  assert.equal(to('/settings/general'), '/store/in/settings/general');
  assert.equal(to('/settings/organization-account/roles/0a1b'), '/store/in/settings/organization-account');
  assert.equal(to('/settings/custom_data/metaobjects/recipe'), '/store/in/settings/custom_data');
  assert.equal(to('/nothing/here'), '/store/in');
});

test('the history of a page speaks the reader’s language, and shows what it does not know as written', () => {
  const t = (words) => (key, values) => {
    assert.ok(words[key], key);
    return words[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
  };
  for (const [message, english] of [
    ['page "A "b" c" created', '“A "b" c” created'],
    ['page "About" unpublished', '“About” hidden'],
    ['page "Copy" duplicated from "About"', '“Copy” duplicated from “About”'],
    ['page "About" restored to version 3', '“About” restored to version 3'],
  ]) {
    assert.equal(historyWords(t(EN), message), english);
    assert.notEqual(historyWords(t(FR), message), english);
  }
  assert.equal(historyWords(t(FR), 'something else'), 'something else');
});
