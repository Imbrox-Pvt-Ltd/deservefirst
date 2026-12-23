/**
 * Storefront · tests/entry-themes.test.mjs
 * Both first-party themes, showing entries: the ready-made types, a type nobody
 * wrote a template for, a type whose fields were renamed, and one with nothing.
 *
 * Asked for over the real handler, with hostile text in every field.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { CUSTOM_FIELD_TYPES, NEW_CONTENT_TYPE, READY_MADE_TYPES } from '@deservefirst/contracts';

import { valueTypeOf } from '../../../dist/modules/content/contracts/index.js';
import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { FilesystemThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const TOOLS = join(import.meta.dirname, '../../../../../tools/platform-cli');
const evil = (field) => `${field}"'></title></style></script><img src=x onerror=${field}>`;
const LEAK = /<img src=x onerror=(\w+)|(\w+)"'>/;

const VALUES = {
  single_line_text: (key) => evil(key), multi_line_text: (key) => `${evil(key)}\nsecond line`,
  rich_text: () => '<p>Rich <strong>body</strong></p><ol><li>One</li><li>Two</li></ol>',
  integer: () => 20, decimal: () => '1.50', boolean: () => true, date: () => '2026-12-05', date_time: () => '2026-06-30T22:30:00.000Z',
  url: () => 'https://x.example/?a=1&b=2', link: (key) => ({ text: evil(key), url: 'https://x.example/?a=1&b=2' }),
  color: () => '#aa3300', rating: () => ({ value: 4.5, scale_min: 1, scale_max: 5 }),
  file_reference: () => 'pic', metaobject_reference: () => 'friend', page_reference: () => 'pg', article_reference: () => 'a', blog_reference: () => 'b',
  mixed_reference: () => ({ kind: 'page', id: 'pg' }),
};
const valueOf = ({ key, type }) => {
  const one = VALUES[type.replace('list.', '')];
  assert.ok(one, `no value for ${type}`);
  return type.startsWith('list.') ? [one(key), one(key)] : one(key);
};

const everyKind = {
  type: 'anything', displayNameKey: 'title', settings: {},
  fields: [{ key: 'title', type: 'single_line_text' }, ...CUSTOM_FIELD_TYPES.map((type) => ({ key: type.replace('.', '_of_'), type }))],
};
const TYPES = [...READY_MADE_TYPES, everyKind];

function site(theme, made, { fields = made.fields, empty = [], entries = 3, pages = true } = {}) {
  const row = {
    id: 't1', type: made.type, name: evil('type'), description: 'STAFF ONLY', updatedAt: null,
    settings: { ...NEW_CONTENT_TYPE, ...made.settings, hasPages: pages, address: 'things', listTitle: evil('list'), onStorefront: true },
    fields: fields.map(({ key, type }) => ({ key, type, name: evil(`name_of_${key}`) })),
  };
  const entry = (at) => ({
    id: `e${at}`, typeId: 't1', type: made.type, handle: `e${at}`, name: evil(`entry_${at}`), nameKey: made.displayNameKey, translatable: true,
    typeAddress: pages ? 'things' : null, url: pages ? `/pages/things/e${at}` : null, templateSuffix: null,
    publishedAt: new Date('2026-01-02T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
    fields: Object.fromEntries(fields.map((field) => [field.key, {
      namespace: made.type, key: field.key, type: valueTypeOf(field.type),
      value: empty === 'all' || empty.includes(field.key) ? null : field.key === made.displayNameKey ? evil(`entry_${at}`) : valueOf(field),
    }])),
  });
  const all = Array.from({ length: entries }, (_, at) => entry(at));
  const friend = { ...entry(0), id: 'friend', name: evil('friend') };
  const data = {
    shop: async () => ({ id: 's', name: 'Shop', handle: 's', domain: 'shop.test', currency: 'USD', enabledLocales: ['en'], defaultLocale: 'en', timeZone: 'Europe/Paris' }),
    settings: async () => ({}), redirects: async () => [], policies: async () => ({}), productCount: async () => 0, collectionCount: async () => 0,
    pageByHandle: async () => null, blogByHandle: async () => null, blogOfArticle: async () => ({ id: 'b', handle: 'news', title: 'News' }),
    contentTypeAt: async (address) => (address === 'things' && pages ? row : null),
    contentTypeNamed: async (type) => (type === made.type ? row : null),
    entryAt: async (_type, handle) => all.find((one) => one.handle === handle) ?? null,
    entriesOf: async (_type, { limit, offset }) => ({ entries: all.slice(offset, offset + limit), total: all.length }),
    publishedEntries: async (ids) => (ids.includes('friend') ? [friend] : []),
    libraryFiles: async (ids) => ids.map((id) => ({ id, name: evil('file'), src: '/f/a.jpg', mimeType: 'image/jpeg', alt: evil('alt'), width: 800, height: 600 })),
    referencedPages: async () => [{ id: 'pg', handle: 'about', title: evil('page') }],
    referencedArticles: async () => [{ id: 'a', blogId: 'b', handle: 'post', title: evil('post') }],
    referencedBlogs: async () => [{ id: 'b', handle: 'news', title: evil('blog') }],
    metafieldsOf: async () => ({}),
  };
  const handler = new StorefrontHandler({
    resolve: async () => ({ storeId: 's1', theme: new FilesystemThemeSource(join(TOOLS, theme)), themeVersion: 'v_1', data }),
  });
  return async (path) => {
    const { status, body } = await handler.handle({ host: 'shop.test', path, query: '', method: 'GET' });
    const html = String(body);
    return { status, html, main: html.slice(html.indexOf('<main'), html.indexOf('</main>')) };
  };
}

const clean = ({ status, html }, where) => {
  assert.equal(status, 200, where);
  assert.doesNotMatch(html, /Liquid error|\[object Object\]|undefined|NaN/i, where);
  const leak = LEAK.exec(html);
  assert.equal(leak, null, `${where}: ${html.slice(Math.max(0, (leak?.index ?? 0) - 200), (leak?.index ?? 0) + 80)}`);
  assert.doesNotMatch(html, /&amp;(quot|lt|gt|#3[49]);/, `${where}: escaped twice`);
  assert.doesNotMatch(html, /STAFF ONLY/, where);
  assert.doesNotMatch(html, /Missing translation|entries\.\w+</i, where);
};

for (const theme of ['blog-theme', 'seed-theme']) {
  for (const made of TYPES) {
    test(`${theme}: ${made.type} has a page and a list, whatever is in it`, async () => {
      const get = site(theme, made);
      const [list, page] = [await get('/pages/things'), await get('/pages/things/e1')];
      clean(list, 'list');
      clean(page, 'page');
      assert.match(list.main, /list&(quot|#34);/);
      for (const at of [0, 1, 2]) assert.match(list.main, new RegExp(`entry_${at}&(quot|#34);`));
      assert.match(page.main, /<h1[^>]*>entry_1&/);
      assert.equal(page.main.match(/<h1/g).length, 1);
      // Whatever the type holds is on its page, once.
      for (const { key, type } of made.fields) {
        if (key === made.displayNameKey || !/^(list\.)?(single|multi)_line_text$|^(list\.)?link$/.test(type)) continue;
        const seen = page.main.match(new RegExp(`${type.endsWith('link') || type.includes('_text') ? '>' : ''}\\s*${key}&(quot|#34);`, 'g')) ?? [];
        assert.equal(seen.length, type.startsWith('list.') ? 2 : 1, `${key} on the page`);
      }
      if (made === everyKind) assert.equal(page.main.match(/--swatch: #aa3300"/g).length, 3);
      if (made.fields.some(({ type }) => type === 'date_time')) assert.match(page.main, /July 1, 2026 <span class="time">12:30 AM/);
    });

    test(`${theme}: ${made.type} looks right when its fields are gone, renamed or empty`, async () => {
      for (const more of [
        { fields: [{ key: made.displayNameKey, type: 'single_line_text' }] },
        { fields: made.fields.map((one) => (one.key === made.displayNameKey ? one : { ...one, key: `${one.key}_2` })) },
        { empty: 'all' },
        { empty: ['photo'] },
        { pages: false },
      ]) {
        const get = site(theme, made, more);
        const where = JSON.stringify(more).slice(0, 80);
        if (more.pages === false) {
          assert.equal((await get('/pages/things')).status, 404);
          continue;
        }
        const [list, page] = [await get('/pages/things'), await get('/pages/things/e1')];
        clean(list, where);
        clean(page, where);
        // No label without a value, no empty frame, no button that leads nowhere.
        assert.doesNotMatch(page.main, /<dd>\s*<\/dd>|<dl[^>]*>\s*<\/dl>|<figure[^>]*>\s*<\/figure>|<ul[^>]*>\s*<\/ul>|href=""|<h2[^>]*>\s*<\/h2>/, where);
        assert.doesNotMatch(list.main, /href=""|src=""/, where);
        if (more.fields?.length > 1) {
          for (const { key, type } of more.fields) {
            if (/^single_line_text$/.test(type) && key !== made.displayNameKey) assert.match(page.main, new RegExp(`>${key}&(quot|#34);`), `${key} is still shown`);
          }
        }
      }
    });
  }

  test(`${theme}: a list with nothing in it says so`, async () => {
    const list = await site(theme, everyKind, { entries: 0 })('/pages/things');
    clean(list, 'empty');
    assert.match(list.main, /Nothing has been published here yet\./);
  });

  test(`${theme}: what a snippet builds before printing it is escaped too`, () => {
    const files = readdirSync(join(TOOLS, theme, 'snippets')).filter((name) => /^(entry|rating|date-time)/.test(name));
    assert.ok(files.length >= 5);
    for (const name of files) {
      const text = readFileSync(join(TOOLS, theme, 'snippets', name), 'utf8');
      for (const [, output] of text.matchAll(/\{\{-?([\s\S]*?)-?\}\}/g)) {
        assert.match(
          output.trim(),
          /\| (escape|escape_once|handle)$|\| escape \| newline_to_br$|\| image_tag: |^'[\w.]+' \| t(: [\w :,]+)?$|^(value|title|facts|words|block\.editor_attributes)$|^heading \| default: 'h3'$/,
          `${name}: ${output}`,
        );
      }
    }
  });
}
