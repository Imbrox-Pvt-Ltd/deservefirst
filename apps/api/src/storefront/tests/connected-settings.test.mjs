/**
 * Storefront · tests/connected-settings.test.mjs
 * What a page shows for a setting that names a record or a field: through the
 * real handler, with hostile text in the fields, and with nothing in them.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NEW_CONTENT_TYPE, fixedKey } from '@deservefirst/contracts';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const EVIL = `"'></title><script>x()</script><img src=x onerror=x()> & {{ shop.name }} {% raw %}`;
const FIELDS = {
  title: ['single_line_text_field', EVIL], empty: ['single_line_text_field', null], size: ['number_integer', 20], day: ['date', '2026-12-05'],
  moment: ['date_time', '2026-06-30T22:30:00.000Z'], body: ['rich_text_field', '<p>Rich <strong>body</strong></p>'],
  lines: ['multi_line_text_field', `one\n${EVIL}`], link: ['url', 'https://x.example/?a=1&b=2'], bad: ['url', 'javascript:alert(1)'],
  quoted: ['url', `/a"onmouseover="x()`], tint: ['color', '#aa3300'], file: ['file_reference', 'pic'], other: ['page_reference', 'pg'],
  post: ['article_reference', 'a1'], posts: ['list.article_reference', ['a1', 'a2']], names: ['list.single_line_text_field', ['One', EVIL]],
  friend: ['metaobject_reference', 'e-friend'], friends: ['list.metaobject_reference', ['e-friend', 'e-pie']],
};
const cell = ([type, value], key) => ({ namespace: 'custom', key, type, value });
const fieldsOf = (all) => Object.fromEntries(Object.entries(all).map(([key, held]) => [key, cell(held, key)]));

const type = {
  id: 't1', type: 'recipe', name: 'Recipes', description: null, updatedAt: null,
  settings: { ...NEW_CONTENT_TYPE, hasPages: true, address: 'recipes', onStorefront: true },
  fields: Object.entries(FIELDS).map(([key, [kind]]) => ({ key, name: key, type: kind })),
};
const entry = (handle, fields = FIELDS) => ({
  id: `e-${handle}`, typeId: 't1', type: 'recipe', handle, name: `Name ${handle}`, nameKey: 'title', translatable: true, typeAddress: 'recipes',
  url: `/pages/recipes/${handle}`, templateSuffix: null, publishedAt: new Date('2026-01-02T00:00:00Z'), updatedAt: null, fields: fieldsOf(fields),
});
const ENTRIES = [entry('pie'), entry('friend', { title: ['single_line_text_field', 'Friend'] })];
const PAGES = [{ id: 'pg', handle: 'about', title: 'About us', body: '<p>We</p>', status: 'active' }, { id: 'pg2', handle: 'new-name', title: 'Moved', body: '', status: 'active' }];
const POSTS = ['a1', 'a2'].map((id) => ({ id, blogId: 'b', handle: id, title: `Post ${id}`, body: '<p>Text</p>', status: 'active', publishedAt: new Date('2026-01-02T00:00:00Z') }));
const BLOGS = [{ id: 'b', handle: 'news', title: 'News' }];

/** `settings` are declared as kind by name; `stored` is what the template holds. */
async function show({ settings, stored, section, metafields = {}, path = '/pages/recipes/pie', language = 'en', more = {}, count = 1 }) {
  const declared = Object.entries(settings).map(([id, one]) => ({ id, ...(typeof one === 'string' ? { type: one } : one) }));
  const template = JSON.stringify({
    sections: Object.fromEntries(Array.from({ length: count }, (_, at) => [`s${at}`, { type: 'one', settings: stored }])),
    order: Array.from({ length: count }, (_, at) => `s${at}`),
  });
  const theme = new InMemoryThemeSource({
    'layout/theme.liquid': '<main>{{ content_for_layout }}</main>',
    'sections/one.liquid': `${section}{% schema %}${JSON.stringify({ name: 'One', settings: declared })}{% endschema %}`,
    'templates/metaobject.json': template, 'templates/page.json': template, 'templates/index.json': template,
    'locales/en.default.json': '{}',
  });
  const asked = [];
  const count1 = (name, answer) => async (...args) => { asked.push(name); return answer(...args); };
  const byId = (rows) => async (ids) => rows.filter(({ id }) => ids.includes(id));
  const data = {
    shop: async () => ({ id: 's', name: 'SHOP NAME', handle: 's', domain: 'shop.test', currency: 'USD', enabledLocales: ['en', 'fr'], defaultLocale: 'en', timeZone: 'Europe/Paris' }),
    settings: async () => ({}), redirects: async () => [], policies: async () => ({}), productCount: async () => 0, collectionCount: async () => 0,
    pageByHandle: async (handle) => PAGES.find((one) => one.handle === handle) ?? null, blogByHandle: async () => null,
    blogOfArticle: async () => BLOGS[0],
    contentTypeAt: async (address) => (address === 'recipes' ? type : null),
    contentTypeNamed: async (name) => (name === 'recipe' ? type : null),
    entryAt: async (_type, handle) => ENTRIES.find((one) => one.handle === handle) ?? null,
    entriesOf: async () => ({ entries: ENTRIES, total: 2 }),
    idsNamed: count1('names', async (kind, names) => new Map(names.flatMap((name) => {
      const found = kind === 'entry' ? ENTRIES.find((one) => `recipe/${one.handle}` === name)
        : kind === 'article' ? POSTS.find((one) => `news/${one.handle}` === name)
          : (kind === 'page' ? PAGES : BLOGS).find((one) => one.handle === name);
      return found ? [[name, found.id]] : [];
    }))),
    publishedEntries: count1('entries', byId(ENTRIES)),
    libraryFiles: async (ids) => ids.map((id) => ({ id, name: 'pic', src: '/f/a.jpg', mimeType: 'image/jpeg', alt: '', width: 8, height: 6 })),
    referencedPages: count1('pages', byId(PAGES)), referencedArticles: count1('posts', byId(POSTS)), referencedBlogs: count1('blogs', byId(BLOGS)),
    metafieldsOf: async () => metafields, ...more,
  };
  const handler = new StorefrontHandler({ resolve: async () => ({ storeId: 's1', theme, themeVersion: `v${Math.random()}`, data }) });
  const { status, body } = await handler.handle({ host: 'shop.test', path: language === 'en' ? path : `/${language}${path}`, query: '', method: 'GET' });
  assert.equal(status, 200, String(body).slice(0, 300));
  const html = String(body);
  return { html, asked, main: /<main>([\s\S]*)<\/main>/.exec(html)?.[1].replace(/<\/?(section|div)[^>]*>/g, '').trim() ?? '' };
}

const one = async (kind, stored, print = '{{ section.settings.x }}', more = {}) =>
  (await show({ settings: { x: kind }, section: `[${print}]`, ...more, stored: { x: stored, ...more.stored } })).main.slice(1, -1);
const FIELD = (key) => `{{ metaobject.${key}.value }}`;

test('a text setting shows the field and escapes it, once, however the theme prints it', async () => {
  for (const print of ['{{ section.settings.x }}', '{{ section.settings.x | escape }}', '<b title="{{ section.settings.x | escape }}">']) {
    const shown = await one('text', FIELD('title'), print);
    assert.match(shown, /&lt;script&gt;x\(\)&lt;\/script&gt;/, print);
    assert.doesNotMatch(shown, /<script|<img|&amp;(lt|quot|#)|SHOP NAME/, print);
  }
});

test('words around a field stay, and are escaped as they are', async () => {
  assert.equal(await one('text', `Ready in ${FIELD('size')} minutes & <b>`), 'Ready in 20 minutes &amp; &lt;b&gt;');
  assert.equal(await one('text', FIELD('names')).then((text) => text.startsWith('One, &')), true);
});

test('a field that holds the name of another field is only text', async () => {
  const shown = await show({
    settings: { x: 'text' }, stored: { x: '{{ page.metafields.custom.a.value }}' }, section: '[{{ section.settings.x }}]', path: '/pages/about',
    metafields: { custom: { a: cell(['single_line_text_field', FIELD('title')], 'a') } },
  });
  assert.match(shown.main, /\{\{ metaobject\.title\.value \}\}/);
});

test('rich text shows formatted fields as they are and plain ones escaped', async () => {
  assert.equal(await one('richtext', FIELD('body')), '<p>Rich <strong>body</strong></p>');
  const plain = await one('richtext', FIELD('title'));
  assert.match(plain, /^<p>.*&lt;script&gt;/);
  assert.doesNotMatch(plain, /<script|<img/);
  const mixed = await one('richtext', `<p onclick="x()">Read ${FIELD('title')}</p><script>y()</script>`);
  assert.doesNotMatch(mixed, /onclick|<script|<img/);
  assert.match(await one('richtext', FIELD('lines')), /^<p>one<\/p><p>&quot;.*&lt;script&gt;/);
});

test('an address can only be followed, in any quotes', async () => {
  assert.equal(await one('url', FIELD('link')).then((url) => url.replaceAll('&amp;', '&')), 'https://x.example/?a=1&b=2');
  assert.doesNotMatch(await one('url', FIELD('bad'), '<a href="{{ section.settings.x }}">'), /javascript/);
  assert.doesNotMatch(await one('url', FIELD('quoted'), '<a href="{{ section.settings.x }}">'), /onmouseover="/);
});

test('a colour, a picture, a page, a post and an entry are what a theme expects of each', async () => {
  assert.equal(await one('color', FIELD('tint'), '{{ section.settings.x }} {{ section.settings.x.red }}'), '#aa3300 170');
  assert.match(await one('image_picker', FIELD('file'), "{{ section.settings.x | image_url: width: 100 }}"), /\/f\/a\.jpg/);
  assert.equal(await one('page', FIELD('other'), '{{ section.settings.x.title }} {{ section.settings.x }}'), 'About us about');
  assert.equal(await one('article', FIELD('post'), '{{ section.settings.x.title }} {{ section.settings.x }}'), 'Post a1 news/a1');
  assert.equal(await one('article_list', FIELD('posts'), '{% for p in section.settings.x %}{{ p.title }},{% endfor %}'), 'Post a1,Post a2,');
  const recipe = { type: 'metaobject', metaobject_type: 'recipe' };
  assert.equal(await one(recipe, FIELD('friend'), '{{ section.settings.x.title }} {{ section.settings.x }}'), 'Friend friend');
  assert.equal(await one({ ...recipe, metaobject_type: 'other' }, FIELD('friend'), '{{ section.settings.x.title }}'), '', 'an entry of another type does not fit');
  assert.equal(await one({ ...recipe, type: 'metaobject_list' }, FIELD('friends'), '{{ section.settings.x.size }}'), '2');
});

test('dates are written in the language of the page, on the store’s clock', async () => {
  assert.equal(await one('text', FIELD('day')), 'December 5, 2026');
  assert.equal(await one('text', FIELD('day'), undefined, { language: 'fr' }), '5 décembre 2026');
  assert.match(await one('text', FIELD('moment')), /July 1, 2026.*12:30/);
});

test('an empty field, one that is gone and one of another kind leave the fixed value', async () => {
  const kept = { stored: { [fixedKey('x')]: 'Before' } };
  for (const key of ['empty', 'deleted', 'body', 'file']) assert.equal(await one('text', FIELD(key), undefined, kept), 'Before', key);
  assert.equal(await one('text', `Only ${FIELD('empty')}`, undefined, kept), 'Before', 'words alone would say nothing');
  assert.equal(await one('text', FIELD('empty')), '', 'never the name of the field');
  assert.equal(await one({ type: 'text', default: 'Default' }, FIELD('empty')), 'Default');
  assert.equal(await one('text', FIELD('size'), undefined, { path: '/pages/about', ...kept }), 'Before', 'a page about no entry');
  assert.equal(await one('text', FIELD('size'), '{{ section.settings["x:fixed"] }}', kept), '', 'the kept value is not a setting');
});

test('a field of one entry shows on any page, and not once a visitor may not see it', async () => {
  const words = '{{ metaobjects.recipe.friend.title.value }}';
  assert.equal(await one('text', words, undefined, { path: '/' }), 'Friend');
  const hidden = { path: '/', more: { publishedEntries: async () => [] }, stored: { [fixedKey('x')]: 'Before' } };
  assert.equal(await one('text', words, undefined, hidden), 'Before');
});

test('settings that name records are the records, and nothing when there is none', async () => {
  const settings = { p: 'page', a: 'article', b: 'blog', e: { type: 'metaobject', metaobject_type: 'recipe' }, l: { type: 'metaobject_list', metaobject_type: 'recipe', limit: 1 } };
  const section = '{{ section.settings.p.title }}|{{ section.settings.a.title }}|{{ section.settings.b.title }}|{{ section.settings.e.title }}|{{ section.settings.l.size }}|{{ section.settings.p }}|{% if section.settings.p == blank %}none{% endif %}';
  const stored = { p: 'about', a: 'news/a1', b: 'news', e: 'friend', l: ['friend', 'gone', 'pie'] };
  assert.equal((await show({ settings, stored, section })).main, 'About us|Post a1|News|Friend|1|about|');
  assert.equal((await show({ settings, stored: { p: 'gone', a: 'gone/x', b: 'gone', e: 'gone', l: ['gone'] }, section })).main, '||||0||none');
  const old = await show({ settings: { p: 'page' }, stored: { p: 'about' }, section: '{{ pages[section.settings.p].title }}', path: '/' });
  assert.equal(old.main, 'About us', 'a theme that looks the handle up itself still finds it');
});

test('a page that was renamed is found by its earlier name, and a new holder of the name wins', async () => {
  const currentHandle = async (kind, handle) => (kind === 'page' && ['old-name', 'about'].includes(handle) ? 'new-name' : null);
  assert.equal(await one('page', 'old-name', '{{ section.settings.x.title }}', { more: { currentHandle } }), 'Moved');
  assert.equal(await one('page', 'about', '{{ section.settings.x.title }}', { more: { currentHandle } }), 'About us');
});

test('many settings on a page are read together', async () => {
  const shown = await show({
    settings: { p: 'page', q: 'page', t: 'text' }, stored: { p: 'about', q: 'new-name', t: '{{ metaobjects.recipe.friend.title.value }}' },
    section: '{{ section.settings.p.title }}{{ section.settings.t }}', count: 25, path: '/',
  });
  assert.equal(shown.main.match(/About usFriend/g).length, 25);
  assert.deepEqual(shown.asked.sort(), ['entries', 'names', 'names', 'pages']);
});

const ID = '0192f0c0-1111-4222-8333-444455556666';
const OWN = `http://files.test/files/s1/files/${ID}-pic.jpg`;
const library = (mimeType, more = {}) => ({
  libraryFiles: async (ids) => ids.filter((id) => id === ID).map((id) => ({
    id, name: 'pic', src: `/files/s1/files/${id}-pic.jpg?v=2`, mimeType, alt: EVIL, width: 800, height: 600, ...more,
  })),
});
const PICTURE = '{{ section.settings.x.width }}x{{ section.settings.x.height }} {{ section.settings.x.presentation.focal_point }} {{ section.settings.x }}';

test('a picture chosen from Files brings its size, its alternative text and its focal point', async () => {
  const more = library('image/jpeg', { focalPoint: { x: 20, y: 70 } });
  assert.equal(await one('image_picker', OWN, PICTURE, { more }), `800x600 20% 70% /files/s1/files/${ID}-pic.jpg?v=2`);
  const tag = await one('image_picker', OWN, '{{ section.settings.x | image_url: width: 100 | image_tag: alt: section.settings.x.alt }}', { more });
  assert.match(tag, /src="[^"]*\?v=2&(amp;)?width=100"/);
  assert.match(tag, /alt="[^"]*&lt;script/);
  assert.match(await one('image_picker', OWN, PICTURE, { more: library('image/jpeg') }), / 50% 50% /);
});

test('an address typed by hand is left as it was typed', async () => {
  for (const address of ['https://cdn.example/a.jpg', '/assets/a.png', `/files/other-store/files/${ID}-pic.jpg`]) {
    assert.equal(await one('image_picker', address, '{{ section.settings.x }}|{{ section.settings.x.width }}', { more: library('image/jpeg') }), `${address}|`);
  }
});

test('a picture that was deleted, or is no picture, is as if none was chosen', async () => {
  const print = '{% if section.settings.x != blank %}shown{% else %}none{% endif %}';
  assert.equal(await one('image_picker', OWN, print, { more: library('image/jpeg') }), 'shown');
  assert.equal(await one('image_picker', OWN, print, { more: { libraryFiles: async () => [] } }), 'none');
  assert.equal(await one('image_picker', OWN, print, { more: library('application/pdf') }), 'none');
});

test('a video chosen from Files or taken from a field can be played', async () => {
  const more = library('video/mp4');
  const print = '{{ section.settings.x | video_tag: controls: true }}';
  assert.match(await one('video', OWN, print, { more }), new RegExp(`<video[^>]*controls[^>]*><source src="/files/s1/files/${ID}-pic\\.jpg\\?v=2" type="video/mp4"></video>`));
  assert.equal(await one('video', 'https://cdn.example/a.mp4', '{{ section.settings.x }}', { more }), 'https://cdn.example/a.mp4');
  const field = '{{ page.metafields.custom.clip.value }}';
  const asField = { more, path: '/pages/about', metafields: { custom: { clip: cell(['file_reference', ID], 'clip') } } };
  assert.match(await one('video', field, print, asField), /<source /);
  assert.equal(await one('video', field, print, { ...asField, more: library('image/jpeg') }), '');
});

test('every picture of a page is read in one query', async () => {
  let queries = 0;
  const { libraryFiles } = library('image/jpeg');
  await show({
    settings: { x: 'image_picker', y: 'image_picker' }, stored: { x: OWN, y: OWN }, section: '{{ section.settings.x.width }}', count: 8,
    more: { libraryFiles: async (ids) => { queries += 1; return libraryFiles(ids); } },
  });
  assert.equal(queries, 1);
});
