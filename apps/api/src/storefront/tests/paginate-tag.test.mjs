/**
 * Storefront · tests/paginate-tag.test.mjs
 * `{% paginate x by n %}`, where `n` is usually not a number.
 *
 * Every test renders, because the bug was in parsing the tag's arguments and a
 * unit test of the slicing would have passed throughout.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const ITEMS = ['a', 'b', 'c', 'd', 'e'];

async function render(template, scope = {}) {
  const source = new InMemoryThemeSource({ 'snippets/x.liquid': template });
  const engine = createThemeEngine(defaultContext({}), { source, globals: {} });
  return engine.renderFile('snippets/x.liquid', { items: ITEMS, ...scope });
}

const BODY = '{% paginate items by SIZE %}{% for i in items %}{{ i }}{% endfor %}{% endpaginate %}';

test('a literal page size slices the list', async () => {
  assert.equal(await render(BODY.replace('SIZE', '2')), 'ab');
});

test('a VARIABLE page size slices the list', async () => {
  /**
   * The bug. The reference theme writes `by product_limit` because the page
   * size is a section setting, and the tag matched `\d+` only — so the whole
   * argument was evaluated as one expression, resolved to nothing, and the
   * body iterated an empty list. No error, no products, nothing to see.
   */
  assert.equal(await render(BODY.replace('SIZE', 'limit'), { limit: 3 }), 'abc');
});

test('a page size that resolves to nothing falls back rather than showing none', async () => {
  // Zero products is indistinguishable from an empty collection, which is the
  // worst possible way to fail.
  assert.equal(await render(BODY.replace('SIZE', 'never_assigned')), 'abcde');
});

test('a numeric string in scope is honoured', async () => {
  // Section settings arrive as strings often enough to matter.
  assert.equal(await render(BODY.replace('SIZE', 'limit'), { limit: '2' }), 'ab');
});

test('the paginate object counts pages from the resolved size', async () => {
  const html = await render(
    '{% paginate items by limit %}{{ paginate.pages }}|{{ paginate.items }}{% endpaginate %}',
    { limit: 2 },
  );
  assert.equal(html, '3|5');
});

test('a dotted name is sliced too, and its owner keeps its other properties', async () => {
  // `{% paginate article.comments by 2 %}` counted pages and showed everything.
  const html = await render(
    '{% paginate post.comments by 2 %}{% for c in post.comments %}{{ c }}{% endfor %}|{{ post.title }}|{{ paginate.pages }}{% endpaginate %}|{{ post.comments | size }}',
    { post: { title: 'T', comments: Promise.resolve(ITEMS) } },
  );
  assert.equal(html, 'ab|T|3|5');
});
