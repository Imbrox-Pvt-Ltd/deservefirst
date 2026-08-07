/**
 * Storefront · tests/section-defaults.test.mjs
 * The values a section has when the template says nothing.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  defaultsOf,
  schemaOf,
  withDefaults,
} from '../../../dist/storefront/domain/section-defaults.js';

test('defaults are read from the schema, skipping settings with none', () => {
  const defaults = defaultsOf({
    settings: [
      { type: 'select', id: 'display_type', default: 'all' },
      { type: 'range', id: 'grid', default: 4 },
      { type: 'text', id: 'title' },
    ],
  });

  assert.equal(defaults.settings.display_type, 'all');
  assert.equal(defaults.settings.grid, 4);
  // No `default` key means the theme said nothing; inventing null would be this
  // module deciding something the author did not.
  assert.ok(!('title' in defaults.settings));
});

test('editor labels are not settings', () => {
  // `header` and `paragraph` entries have no id and nothing reads them.
  const defaults = defaultsOf({
    settings: [{ type: 'header', content: 'Layout' }, { type: 'paragraph', content: 'Hi' }],
  });
  assert.deepEqual(defaults.settings, {});
});

test('block defaults are kept per block type', () => {
  const defaults = defaultsOf({
    blocks: [
      { type: 'slide', settings: [{ id: 'heading', default: 'Hello' }] },
      { type: 'image', settings: [{ id: 'width', default: 100 }] },
    ],
  });

  assert.equal(defaults.blocks.slide.heading, 'Hello');
  assert.equal(defaults.blocks.image.width, 100);
  assert.equal(defaults.blocks.slide.width, undefined, 'block types must not bleed');
});

test('a stored value always wins, including false, zero and empty', () => {
  /**
   * The whole reason this is a spread and not `??`. A merchant who switched
   * something off did so deliberately, and a truthiness check would quietly
   * turn it back on at the next render.
   */
  const defaults = { enabled: true, count: 5, label: 'Default' };
  assert.equal(withDefaults(defaults, { enabled: false }).enabled, false);
  assert.equal(withDefaults(defaults, { count: 0 }).count, 0);
  assert.equal(withDefaults(defaults, { label: '' }).label, '');
});

test('an absent key falls through to the default', () => {
  assert.equal(withDefaults({ grid: 4 }, {}).grid, 4);
  assert.equal(withDefaults({ grid: 4 }, undefined).grid, 4);
});

test('the schema block is pulled out of a section file', () => {
  const liquid = `<div>hi</div>\n{% schema %}\n{"settings":[{"id":"a","default":1}]}\n{% endschema %}`;
  assert.equal(defaultsOf(schemaOf(liquid)).settings.a, 1);

  // The whitespace-trimming form is the one most themes actually write.
  const trimmed = `{%- schema -%}{"settings":[{"id":"b","default":2}]}{%- endschema -%}`;
  assert.equal(defaultsOf(schemaOf(trimmed)).settings.b, 2);
});

test('a malformed or missing schema yields no defaults rather than throwing', () => {
  // One broken section must not stop a page rendering.
  assert.equal(schemaOf('{% schema %}{ not json }{% endschema %}'), null);
  assert.equal(schemaOf('<div>no schema here</div>'), null);
  assert.deepEqual(defaultsOf(null).settings, {});
  assert.deepEqual(defaultsOf('a string').settings, {});
});

test('a schema with unexpected shapes is tolerated', () => {
  assert.deepEqual(defaultsOf({ settings: 'not an array' }).settings, {});
  assert.deepEqual(defaultsOf({ blocks: [null, 3, { noType: true }] }).blocks, {});
});
