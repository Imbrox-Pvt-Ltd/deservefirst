/**
 * Platform CLI · tests/theme-phone.test.mjs
 * The rules that keep both themes inside a phone's screen. Each was a page that
 * scrolled sideways, a word cut in two, or a title away from its label.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const rule = (css, selector) => css.split('\n').find((line) => line.startsWith(`${selector} {`)) ?? '';

test('a long tag breaks inside its box', () => {
  assert.match(rule(read('blog-theme/assets/theme.css'), '.tags a'), /overflow-wrap: anywhere/);
});

test('the starter search button keeps its word, and a table its words', () => {
  const css = read('seed-theme/assets/theme.css');
  assert.match(rule(css, '.search-form button'), /white-space: nowrap/);
  assert.match(rule(css, '.rte table'), /overflow-wrap: break-word/);
});

test('a title beside "Newer post" stays on the side of its label, whichever way it reads', () => {
  for (const file of ['blog-theme/sections/article-navigation.liquid', 'seed-theme/templates/article.liquid']) {
    assert.equal(read(file).match(/<bdi>{{ (?:older|newer)\.title/g)?.length, 2, file);
  }
});

test('the starter names the tag in the title of its page', () => {
  assert.match(read('seed-theme/layout/theme.liquid'), /capture title.*current_tags/);
});
