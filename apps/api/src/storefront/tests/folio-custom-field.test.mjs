/**
 * Storefront · tests/folio-custom-field.test.mjs
 * Folio's "Custom field" block, an addition of ours: a field on the page
 * without a theme that was written for it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { articleDrop, createDropContext, pageDrop } from '../../../dist/storefront/domain/drops/index.js';
import { flattenTranslations } from '../../../dist/storefront/domain/index.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';
import { FilesystemThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const FOLIO = join(import.meta.dirname, '../../../../../tools/platform-cli/blog-theme');
const words = flattenTranslations(JSON.parse(readFileSync(join(FOLIO, 'locales/en.default.json'), 'utf8')));
const engineFor = (design) =>
  createThemeEngine(defaultContext({ translations: words }), {
    source: new FilesystemThemeSource(FOLIO),
    globals: { request: { design_mode: design, locale: 'en' } },
  });

const values = {
  note: ['single_line_text_field', '<img src=x onerror=alert(1)>'],
  bio: ['rich_text_field', '<p>Two <strong>words</strong></p>'],
  on: ['boolean', true],
  off: ['boolean', false],
  day: ['date', '2026-12-05'],
  blank: ['single_line_text_field', ''],
};
const context = createDropContext({
  currency: 'USD', locale: 'en', baseUrl: 'https://shop.test',
  load: {
    metafieldsOf: async () => ({
      custom: Object.fromEntries(
        Object.entries(values).map(([key, [type, value]]) => [key, { namespace: 'custom', key, type, value }]),
      ),
    }),
  },
});
const row = { id: 'r', handle: 'r', title: 'R', blogId: 'b', body: '<p>Body</p>' };

async function block(field, { heading = '', design = false, on = 'article' } = {}) {
  const section = { id: 's', settings: {}, blocks: [{ type: 'custom_field', settings: { field, heading }, editor_attributes: '' }] };
  return engineFor(design).renderFile(`sections/main-${on}.liquid`, {
    section, blog: null, article: articleDrop(row, context), page: pageDrop(row, context),
  });
}

test('a field is shown as what it is, with the heading the merchant wrote', async () => {
  assert.match(await block('custom.bio', { heading: 'About <me>' }), /About &lt;me&gt;<\/h2>[\s\S]*<strong>words<\/strong>/);
  assert.match(await block('custom.on'), />Yes</);
  assert.match(await block('custom.off'), />No</);
  assert.match(await block('custom.day'), /datetime="2026-12-05"/);
  assert.match(await block('custom.bio', { on: 'page' }), /<strong>words<\/strong>/);
});

test('text never becomes markup', async () => {
  const html = await block('custom.note');
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/);
});

test('a field that is empty, private or mistyped prints nothing, except in the editor', async () => {
  for (const field of ['custom.blank', 'custom.hidden', 'other.bio', 'bio', '']) {
    assert.doesNotMatch(await block(field, { heading: 'Heading' }), /custom-field|Heading/, field);
    const inEditor = await block(field, { heading: 'Heading', design: true });
    assert.match(inEditor, /This custom field is empty here/, field);
  }
});
