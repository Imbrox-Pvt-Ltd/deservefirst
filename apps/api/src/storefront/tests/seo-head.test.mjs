/**
 * Storefront · tests/seo-head.test.mjs
 * The description a search result shows, and the group a layout asks for.
 *
 * **B40-001 / B40-005**, both found by walking §3.14's checklist against the
 * demo store rather than by reading code.
 *
 * The description one is small and everywhere: `page_description` was the
 * literal `''`, so Broadcast's `social-meta.liquid` — which derives THREE tags
 * from it — shipped an empty `<meta name="description">` and an `og:description`
 * reading the SHOP'S NAME on every product page. The data was there: the same
 * page's JSON-LD already carried `"description": "Soft and breathable."`.
 *
 * The section-group one is larger. `{% sections 'group-header' %}` read a key
 * nothing set and returned `''`, so no store has ever rendered a header, a
 * navigation, an announcement bar or a footer — while `renderSectionGroup`,
 * which does the job correctly, was called by nothing but its own two tests.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  metaDescriptionFrom,
  sectionGroupNames,
} from '../../../dist/storefront/domain/index.js';

// ------------------------------------------------- the description (B40-001)

test('a description comes from the page, not from the shop', () => {
  /**
   * The defect, stated as the property. Before this, a product with a
   * description still produced nothing and the theme fell through to
   * `shop.name` — so every product on every store shared one summary.
   */
  assert.equal(metaDescriptionFrom('<p>Soft and breathable.</p>'), 'Soft and breathable.');
});

test('markup never reaches a meta tag', () => {
  const html = '<p>Linen <strong>shirt</strong> &amp; trousers.</p>';
  const text = metaDescriptionFrom(html);

  assert.equal(text, 'Linen shirt & trousers.');
  assert.ok(!text.includes('<'), text);
  // `&amp;` in a meta description is what a search result then displays,
  // character for character.
  assert.ok(!text.includes('&amp;'), text);
});

test('block boundaries are word boundaries', () => {
  // Without this "<p>One</p><p>Two</p>" becomes "OneTwo", which is not a word
  // in any language and looks like a bug to whoever reads the search result.
  assert.equal(metaDescriptionFrom('<p>One</p><p>Two</p>'), 'One Two');
  assert.equal(metaDescriptionFrom('First line<br>Second line'), 'First line Second line');
});

test('the first candidate that says something wins', () => {
  /**
   * An article passes its excerpt then its body. The excerpt is what an author
   * wrote for the purpose, so an empty one must fall through rather than
   * winning by being first.
   */
  assert.equal(metaDescriptionFrom('', '<p>The body.</p>'), 'The body.');
  assert.equal(metaDescriptionFrom(null, undefined, '<p>Third.</p>'), 'Third.');
  assert.equal(metaDescriptionFrom('   ', '<p>Not blank.</p>'), 'Not blank.');
  assert.equal(metaDescriptionFrom('<p>Excerpt.</p>', '<p>Body.</p>'), 'Excerpt.');
});

test('nothing to say means no description, not an invented one', () => {
  /**
   * The important refusal. Manufacturing "Linen Shirt — Demo Store" here would
   * put a sentence nobody wrote into a search result and take the decision away
   * from the merchant, who has an admin field for exactly this. Empty lets the
   * theme's own `default:` chain take over, which is what a theme author
   * expects.
   */
  assert.equal(metaDescriptionFrom(), '');
  assert.equal(metaDescriptionFrom(null, undefined, ''), '');
  assert.equal(metaDescriptionFrom('<p></p>', '<div>  </div>'), '');
});

test('a long description is cut at a word, with an ellipsis', () => {
  const long = `${'word '.repeat(80)}end`;
  const text = metaDescriptionFrom(long);

  assert.ok(text.length <= 161, `${text.length} characters`);
  assert.ok(text.endsWith('…'), text.slice(-20));
  // Cut at a space: "…wor…" is worse than a shorter sentence.
  assert.ok(!/\w…$/.test(text.replace(/word…$/, '')), text.slice(-20));
});

test('one very long word is cut hard rather than returned whole', () => {
  // No space to fall back to. Returning something longer than asked for would
  // be the bug this bound exists to prevent.
  const text = metaDescriptionFrom('x'.repeat(400));
  assert.ok(text.length <= 161, `${text.length} characters`);
});

// ---------------------------------------------- the section groups (B40-005)

test('the groups come from the layout that asks for them', () => {
  /**
   * Read out of the layout source rather than kept in a list somewhere else,
   * so a theme that adds a group gets it without the platform being told.
   */
  const layout = `
    <body>
      {% sections 'group-header' %}
      {%- sections "group-overlay" -%}
      {{ content_for_layout }}
      {% sections 'group-footer' %}
    </body>`;

  assert.deepEqual(sectionGroupNames(layout), ['group-header', 'group-overlay', 'group-footer']);
});

test('a group rendered twice is only looked up once', () => {
  // A sticky header and a mobile one is the usual reason. Rendering it twice
  // would be identical work for identical output.
  const layout = `{% sections 'group-header' %}...{% sections 'group-header' %}`;
  assert.deepEqual(sectionGroupNames(layout), ['group-header']);
});

test('a layout with no groups asks for none', () => {
  assert.deepEqual(sectionGroupNames('<body>{{ content_for_layout }}</body>'), []);
  // `{% section %}` is the singular tag and a different thing entirely — it
  // names a Liquid file, not a group.
  assert.deepEqual(sectionGroupNames(`{% section 'header' %}`), []);
});

// -------------------------------------------------- the sitemap (B40-002/003)

/**
 * **B40-002.** The index advertised six kinds and `sitemapEntries` answered
 * four; `article` and `blog` fell to `default: return []`. So every published
 * post on every store was announced to crawlers and listed nowhere — three of
 * them on the demo store.
 *
 * The two lists are one list now, which is the only durable fix: an index entry
 * that has no query behind it cannot exist if the index is built from the same
 * array the handler validates against.
 */
test('every advertised sitemap kind has a query behind it', async () => {
  const { SITEMAP_KINDS } = await import('../../../dist/storefront/domain/index.js');
  const source = readDataSource();

  // The `case 'x':` labels inside `sitemapEntries`, which is what actually
  // decides whether a kind returns anything.
  const body = source.slice(source.indexOf('async sitemapEntries('));
  const answered = new Set(
    [...body.slice(0, body.indexOf('\n  private')).matchAll(/case '([a-z-]+)':/g)].map(
      (match) => match[1],
    ),
  );

  const advertised = [...SITEMAP_KINDS].sort();
  assert.deepEqual(
    advertised.filter((kind) => !answered.has(kind)),
    [],
    'a kind in the index with no case in sitemapEntries is announced and empty',
  );
});

test('the sitemap kinds exclude policies on purpose', async () => {
  const { SITEMAP_KINDS, DEFAULT_PRIORITY } = await import(
    '../../../dist/storefront/domain/index.js'
  );

  // Policies are reachable as pages, so listing them again would be the
  // duplicate content §3.14 exists to prevent.
  assert.ok(!SITEMAP_KINDS.includes('policy'));
  assert.ok(Object.keys(DEFAULT_PRIORITY).includes('policy'), 'still has a priority when rendered');
});

/** The data file's text, for the sweep above. */
function readDataSource() {
  const url = new URL('../infrastructure/sql-storefront-data.ts', import.meta.url);
  return readFileSync(url, 'utf8');
}

import { readFileSync } from 'node:fs';
