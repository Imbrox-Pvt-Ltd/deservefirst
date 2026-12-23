/**
 * Storefront · tests/theme-editor-documents.test.mjs
 * What the theme editor may open, change, put back and show.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EditorService, baseVersionOf, InMemoryDraftStore, keepInPreview } from '../../../dist/storefront/application/index.js';
import {
  TEMPLATE_MODULES,
  applyEdit,
  contentLookup,
  createLookupBudget,
  documentKindOf,
  openDocument,
  openPreview,
  serialiseTemplate,
  signPreview,
  suffixesFor,
  templateSuffixFrom,
  templatesInOrder,
} from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const schemas = {
  schemaFor: (type) =>
    ({
      text: {
        name: 'Text',
        settings: [
          { type: 'richtext', id: 'body', label: 'Body' },
          { type: 'range', id: 'size', label: 'Size', min: 1, max: 5, step: 1, default: 2 },
        ],
        blocks: [{ type: 'line', name: 'Line' }],
        presets: [{ name: 'Text' }],
        disabled_on: { groups: ['header'] },
      },
      bar: { name: 'Bar', limit: 1, presets: [{ name: 'Bar' }], enabled_on: { groups: ['header'] } },
    })[type],
};
let id = 0;
const edit = (document, action) =>
  applyEdit(document, { action, expectedVersion: document.version }, schemas, () => `n${++id}`);
const template = (overrides = {}) => ({
  templatePath: 'templates/index.json',
  version: 1,
  sections: [
    { id: 'text', type: 'text', settings: { size: 2 }, blocks: [{ id: 'l', type: 'line', settings: {} }], disabled: false },
  ],
  ...overrides,
});

test('only files made of sections or settings can be opened', () => {
  assert.equal(documentKindOf('templates/page.contact.json'), 'template');
  assert.equal(documentKindOf('sections/header-group.json'), 'group');
  assert.equal(documentKindOf('config/settings_data.json'), 'settings');
  for (const path of ['templates/../config/x.json', 'layout/theme.liquid', 'locales/en.json', '/etc/passwd', '']) {
    assert.equal(documentKindOf(path), null, path);
  }
});

test('saving a template keeps its layout, and a group keeps its kind', () => {
  for (const [path, extra] of [
    ['templates/password.json', { layout: 'password' }],
    ['sections/header-group.json', { type: 'header', name: 'Header' }],
  ]) {
    const file = JSON.stringify({ ...extra, sections: { a: { type: 'text', settings: {} } }, order: ['a'] });
    const saved = JSON.parse(serialiseTemplate({ templatePath: path, version: 1, ...openDocument(path, file) }));
    assert.deepEqual({ ...saved, sections: undefined, order: undefined }, { ...extra, sections: undefined, order: undefined });
  }
});

test('theme settings that only name a preset are written out in full', () => {
  const path = 'config/settings_data.json';
  const opened = openDocument(path, JSON.stringify({ current: 'Dusk', presets: { Dusk: { ink: '#123456' } } }));
  assert.deepEqual(opened.sections[0].settings, { ink: '#123456' });
  assert.deepEqual(JSON.parse(serialiseTemplate({ templatePath: path, version: 1, ...opened })).current, { ink: '#123456' });
});

test('a section goes only where its schema allows, templates and groups alike', () => {
  const header = template({ templatePath: 'sections/header-group.json', sections: [], extra: { type: 'header' } });
  assert.throws(() => edit(header, { kind: 'add_section', sectionType: 'text' }), { code: 'not_allowed_here' });
  assert.throws(() => edit(template(), { kind: 'add_section', sectionType: 'bar' }), { code: 'not_allowed_here' });
  const added = edit(header, { kind: 'add_section', sectionType: 'bar' });
  assert.throws(() => edit(added, { kind: 'duplicate_section', sectionId: 'bar' }), { code: 'limit_reached' });
});

test('a duplicate sits below its original and shares no block id with it', () => {
  const [first, second] = edit(template(), { kind: 'duplicate_section', sectionId: 'text' }).sections;
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.blocks[0].id, second.blocks[0].id);
});

test('a hidden block stays in the file, hidden', () => {
  const hidden = edit(template(), { kind: 'toggle_block', sectionId: 'text', blockId: 'l', disabled: true });
  const again = openDocument(hidden.templatePath, serialiseTemplate(hidden));
  assert.equal(again.sections[0].blocks[0].disabled, true);
});

test('undo puts back exactly what was there', () => {
  const before = template();
  const after = edit(before, { kind: 'remove_section', sectionId: 'text' });
  assert.deepEqual(edit(after, { kind: 'restore', sections: before.sections }).sections, before.sections);
});

test('undo accepts nothing an edit would refuse', () => {
  const [section] = template().sections;
  for (const sections of [
    null,
    [{ ...section, type: 'nothing-like-it' }],
    [section, section],
    [{ ...section, id: '"><script>' }],
    [{ ...section, settings: { size: 99 } }],
  ]) {
    assert.throws(() => edit(template(), { kind: 'restore', sections }), { code: 'invalid' });
  }
});

test('rich text is cleaned as it is saved', () => {
  const saved = edit(template(), {
    kind: 'update_settings',
    sectionId: 'text',
    settings: { body: '<p>Hi<script>alert(1)</script></p>' },
  });
  assert.ok(!saved.sections[0].settings.body.includes('script'));
});

test('a new template is a draft copied from one of its own kind', async () => {
  const file = JSON.stringify({ sections: { a: { type: 'text', settings: {} } }, order: ['a'] });
  const session = {
    themeId: 'thm_1',
    source: new InMemoryThemeSource({ 'templates/page.json': file, 'templates/page.wide.liquid': 'x', 'templates/index.json': file }),
  };
  const editor = new EditorService(new InMemoryDraftStore(), () => 'n');
  const made = await editor.createTemplate(session, { type: 'page', name: 'À propos' });
  assert.equal(made.templatePath, 'templates/page.a-propos.json');
  assert.equal((await editor.pendingFiles(session)).length, 1);

  await assert.rejects(editor.createTemplate(session, { type: 'page', name: 'a propos' }), { code: 'exists' });
  await assert.rejects(editor.createTemplate(session, { type: 'page', name: 'Wide' }), { code: 'exists' });
  await assert.rejects(editor.createTemplate(session, { type: 'page', name: '!!!' }), { code: 'invalid' });
  await assert.rejects(
    editor.createTemplate(session, { type: 'page', name: 'x', basedOn: 'templates/index.json' }),
    { code: 'invalid' },
  );
});

test('suffixes come from the files, for one kind of record', () => {
  const paths = ['templates/page.json', 'templates/page.b.json', 'templates/page.a.liquid', 'templates/blog.c.json'];
  assert.deepEqual(suffixesFor('page', paths), ['a', 'b']);
  assert.equal(templateSuffixFrom('  Long Read! '), 'long-read');
});

test('a preview link opens one theme in one store until it expires', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const token = signPreview('secret', 'store_1', 'thm_1', now);
  assert.deepEqual(openPreview('secret', 'store_1', token, now), { themeId: 'thm_1' });
  // The version an asset URL carries has the theme's own version after it.
  assert.deepEqual(openPreview('secret', 'store_1', `${token}.v_1`, now), { themeId: 'thm_1' });
  assert.equal(openPreview('secret', 'store_2', token, now), null);
  assert.equal(openPreview('other', 'store_1', token, now), null);
  assert.equal(openPreview('secret', 'store_1', token.replace('thm_1', 'thm_2'), now), null);
  assert.equal(openPreview('secret', 'store_1', token, new Date('2026-01-02T00:00:00Z')), null);
  for (const nonsense of [null, '', 'v_0123456789abcdef', 'a.b.c']) {
    assert.equal(openPreview('secret', 'store_1', nonsense, now), null);
  }
});

test('a redirect inside a preview stays inside it', () => {
  const preview = { themeId: 'thm_1', token: 'tok', designMode: false };
  assert.equal(keepInPreview('/fr/x?a=1', preview), '/fr/x?a=1&preview_theme_id=thm_1&preview_token=tok');
  assert.equal(keepInPreview('https://elsewhere.test/', preview), 'https://elsewhere.test/');
  assert.equal(keepInPreview('//elsewhere.test/', preview), '//elsewhere.test/');
});

test('content by handle is loaded once and counted against the budget', async () => {
  const asked = [];
  const posts = contentLookup(
    {
      kind: 'article',
      budget: createLookupBudget(2),
      factory: (row) => row,
      load: async (key) => {
        asked.push(key);
        return key === 'news/missing' ? null : { key };
      },
    },
    // The factory above builds nothing that reads it.
    {},
  );
  assert.deepEqual(await posts['News/First Post'], { key: 'news/first-post' });
  await posts['news/first-post'];
  assert.equal(await posts['news/missing'], null);
  assert.equal(await posts['news/third'], null, 'past the budget nothing is loaded');
  assert.deepEqual(asked, ['news/first-post', 'news/missing']);
  assert.equal(posts.then, undefined);
});

test('templates come in the order merchants look for them, alternates after their default', () => {
  const paths = ['404.liquid', 'article.long.json', 'article.json', 'cart.json', 'page.json', 'product.json', 'index.json'];
  const order = (offered) => templatesInOrder(paths.map((path) => `templates/${path}`), offered).map((path) => path.slice(10));
  assert.deepEqual(order(), ['index.json', 'product.json', 'page.json', 'cart.json', 'article.json', 'article.long.json', '404.liquid']);

  const off = new Set(['catalog', 'checkout']);
  assert.deepEqual(
    order((type) => !off.has(TEMPLATE_MODULES[type])),
    ['index.json', 'page.json', 'article.json', 'article.long.json', '404.liquid'],
  );
});

test('a tab opened before a save cannot edit what was saved after it', async () => {
  const drafts = new InMemoryDraftStore();
  const source = new InMemoryThemeSource({ 'templates/index.json': serialiseTemplate(template()) });
  const service = new EditorService(drafts, () => `s${++id}`);
  const session = (versionRef) => ({ themeId: 't', source, schemas, baseVersion: baseVersionOf(versionRef) });
  const opened = await service.open(session('v_00000010aaaaaaaa'), 'templates/index.json');

  const change = { action: { kind: 'remove_section', sectionId: 'text' }, expectedVersion: opened.version };
  await assert.rejects(service.edit(session('v_00000020aaaaaaaa'), 'templates/index.json', change), { code: 'conflict' });
  await service.edit(session('v_00000010aaaaaaaa'), 'templates/index.json', change);
});

test('a template written in code is refused as an edit, not parsed as sections', async () => {
  const source = new InMemoryThemeSource({ 'templates/index.liquid': '<h1>{{ shop.name | escape }}</h1>' });
  const service = new EditorService(new InMemoryDraftStore(), () => 'x');
  await assert.rejects(service.open({ themeId: 't', source, schemas }, 'templates/index.liquid'), /is code/);
});
