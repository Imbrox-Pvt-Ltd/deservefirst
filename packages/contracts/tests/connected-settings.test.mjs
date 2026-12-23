/**
 * Contracts · tests/connected-settings.test.mjs
 * What counts as a setting that shows a field, and which fields fit it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  canConnect, fieldFits, fixedKey, isConnected, partsOfSetting, plainKind, readSource, settingOfFixedKey, sourcesIn, writeSource,
} from '../dist/index.js';

const SOURCES = [
  [{ from: 'record', record: 'article', namespace: 'custom', key: 'subtitle' }, '{{ article.metafields.custom.subtitle.value }}'],
  [{ from: 'entry', key: 'cooking_time' }, '{{ metaobject.cooking_time.value }}'],
  [{ from: 'named', type: 'recipe', handle: 'apple-pie', key: 'title' }, '{{ metaobjects.recipe.apple-pie.title.value }}'],
  [{ from: 'named', type: 'recipe', handle: 'tarte-à-l’ail', key: 'title' }, "{{ metaobjects.recipe['tarte-à-l’ail'].title.value }}"],
];

test('a source is read back as it was written', () => {
  for (const [source, words] of SOURCES) {
    assert.equal(writeSource(source), words);
    assert.deepEqual(sourcesIn(words), [source]);
  }
});

test('what themes write themselves is read too', () => {
  const field = { from: 'record', record: 'page', namespace: 'custom', key: 'note' };
  for (const words of [
    '{{page.metafields.custom.note}}', '{{- page.metafields.custom.note.value -}}',
    "{{ page.metafields['custom'].note | metafield_tag }}", '{{ page.metafields.custom.note.value | escape }}',
  ]) assert.deepEqual(sourcesIn(words), [field], words);
  assert.equal(sourcesIn('{{ article.title }}')[0].from, 'attribute');
});

test('a key called value is a key', () => {
  assert.deepEqual(readSource('metaobject.value'), { from: 'entry', key: 'value' });
  assert.deepEqual(sourcesIn(writeSource({ from: 'entry', key: 'value' })), [{ from: 'entry', key: 'value' }]);
});

test('nothing else a theme could write is a source', () => {
  for (const words of [
    '{{ settings.secret }}', '{{ shop.name }}', '{% if article %}', '{{ article.metafields.custom.note | append: "x" }}',
    '{{ article }}', '{{ article.constructor }}', '{{ article.__proto__ }}', '{{ metaobjects.recipe }}', '{{ customer.email }}', '{{ }}', '{{',
    '{{ metaobjects.recipe.a.b.c.d }}', '{{ article.metafields[key].x }}',
  ]) {
    assert.deepEqual(sourcesIn(words), [], words);
    assert.equal(partsOfSetting(words).join(''), words, 'and it stays as it was typed');
  }
});

test('words stay around the fields they were written with', () => {
  assert.deepEqual(partsOfSetting('For {{ {{ metaobject.title.value }}, now').map((part) => part.key ?? part), ['For {{ ', 'title', ', now']);
});

test('a setting shows only the fields that fit it', () => {
  const fits = [
    ['text', 'single_line_text'], ['text', 'number_integer'], ['text', 'list.single_line_text_field'], ['richtext', 'rich_text_field'],
    ['url', 'url'], ['color', 'color'], ['image_picker', 'file_reference'], ['page', 'page_reference'], ['article', 'article_reference'],
    ['blog', 'blog_reference'], ['metaobject', 'metaobject_reference'], ['metaobject_list', 'list.metaobject_reference'],
  ];
  for (const [setting, kind] of fits) assert.equal(fieldFits(setting, kind), true, `${setting} ${kind}`);
  const wrong = [['text', 'rich_text'], ['url', 'single_line_text'], ['color', 'url'], ['image_picker', 'list.file_reference'], ['page', 'blog_reference'], ['checkbox', 'boolean']];
  for (const [setting, kind] of wrong) assert.equal(fieldFits(setting, kind), false, `${setting} ${kind}`);
  assert.equal(canConnect('constructor'), false);
  assert.deepEqual(['single_line_text_field', 'list.number_integer', 'url'].map(plainKind), ['single_line_text', 'list.integer', 'url']);
  assert.equal(isConnected('checkbox', '{{ metaobject.title.value }}'), false);
});

test('the value from before is kept under a name no setting has', () => {
  assert.equal(settingOfFixedKey(fixedKey('heading')), 'heading');
  assert.equal(settingOfFixedKey('heading'), null);
});

test('a long value made to be slow is read once', () => {
  const texts = ['{{'.repeat(100_000), '{{ '.repeat(80_000) + '}}', '{{ a }}'.repeat(40_000), "{{ metaobjects['".repeat(20_000)];
  const from = performance.now();
  for (const text of texts) partsOfSetting(text);
  assert.ok(performance.now() - from < 1500, `${performance.now() - from} ms`);
});
