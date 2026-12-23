/**
 * Platform CLI · tests/sanitise-bodies.test.mjs
 * The repair pass must hold each field to the rule its own editor holds it to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { sanitiseRichText } from '../../../packages/contracts/dist/rich-text.js';
import { RICH_TEXT_FIELDS } from '../src/sanitise-bodies.mjs';

const STAFF = sanitiseRichText(
  '<p style="text-align:center"><span style="color:#f00">A &amp; B</span></p>' +
    '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>',
  'staffContent',
).html;

const profileOf = (table, column, field) =>
  RICH_TEXT_FIELDS.find(
    (entry) => entry.table === table && entry.column === column && entry.field === field,
  )?.profile;

test('what a page or post body may hold is untouched by the pass', () => {
  for (const [table, column, field] of [
    ['pages', 'body'],
    ['blog_posts', 'body'],
    ['pages_translations', 'value', 'body'],
    ['blog_posts_translations', 'value', 'body'],
  ]) {
    assert.equal(sanitiseRichText(STAFF, profileOf(table, column, field)).html, STAFF, table);
  }
});

test('a policy and an excerpt are held to the stricter rule', () => {
  for (const [table, column] of [['policies', 'body'], ['blog_posts', 'excerpt']]) {
    assert.equal(sanitiseRichText(STAFF, profileOf(table, column)).html, '<p><span>A &amp; B</span></p>');
  }
});

test('every field names a profile, and none lets a script through', () => {
  for (const { table, profile } of RICH_TEXT_FIELDS) {
    assert.ok(['default', 'staffContent'].includes(profile), table);
    const { html } = sanitiseRichText('<p onclick="x()">a</p><script>x</script><iframe src="https://evil.test"></iframe>', profile);
    assert.equal(html, '<p>a</p>', table);
  }
});
