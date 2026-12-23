/**
 * Content · tests/blog-rename.test.mjs
 * Renaming a blog, and translating its title (**B55-005**).
 *
 * A blog is the last entity on this platform that was created implicitly —
 * "News", the first time somebody saved a post — and could never be changed
 * afterwards, because the resource has a read surface and had no writer. Its
 * title is the heading on `/blogs/news`, so a French shop had one English word
 * left on the page.
 *
 * What is pinned here is what a merchant can actually hit: the refusals carry a
 * catalogue key and its values (§4.9.4 / §9.24) rather than only an English
 * sentence, the handle is NOT renamed with the title, and a rename marks the
 * translation for review — because a French title describing a blog that has
 * been renamed is exactly what "needs review" is for.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { BlogService } from '../../../../dist/modules/content/application/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const BLOG = { id: 'blg_1', title: 'News', handle: 'news', commentPolicy: 'moderated', version: 1 };

function store(initial = BLOG) {
  let row = { ...initial };
  return {
    get row() {
      return row;
    },
    findById: async (id) => (id === row.id ? { ...row } : null),
    update: async (next) => {
      row = { ...next };
      return { ...row };
    },
    list: async () => ({ nodes: [{ ...row }], pageInfo: {} }),
    insert: async (blog) => blog,
  };
}

function translationPort() {
  const outdated = [];
  const rows = {};
  return {
    outdated,
    rows,
    forOwner: async (_id, locale) => ({ ...(rows[locale] ?? {}) }),
    save: async (_id, locale, field, value) => {
      rows[locale] = { ...(rows[locale] ?? {}), [field]: { value, outdated: false } };
    },
    clear: async (_id, locale, field) => {
      const held = { ...(rows[locale] ?? {}) };
      delete held[field];
      rows[locale] = held;
    },
    markOutdated: async (_id, fields) => {
      outdated.push(...fields);
    },
  };
}

const service = (blogs, port, locales = ['en', 'fr-CA']) =>
  new BlogService(blogs, port, async () => locales);

test('a blog can finally be renamed', async () => {
  const blogs = store();
  const saved = await service(blogs, translationPort()).rename('blg_1', 1, '  Journal  ', PUBLISHER);

  assert.equal(saved.title, 'Journal', 'trimmed, not stored raw');
  assert.equal(saved.version, 2);
});

test('the HANDLE does not move with the title', async () => {
  /**
   * A blog's handle is its URL. Renaming "News" to "Journal" must not silently
   * relocate `/blogs/news` — that is a redirect, every menu entry that names
   * it, and the translated-address question §37.6 owns. The screen shows the
   * handle and does not offer to change it; this is the half that makes that
   * true in the service rather than only in the UI.
   */
  const blogs = store();
  const saved = await service(blogs, translationPort()).rename('blg_1', 1, 'Journal', PUBLISHER);

  assert.equal(saved.handle, 'news');
});

test('an empty title is refused with a code a screen can translate', async () => {
  const blogs = store();

  await assert.rejects(
    () => service(blogs, translationPort()).rename('blg_1', 1, '   ', PUBLISHER),
    (error) => error.status === 422 && error.reason === 'blog.title.required',
  );
  assert.equal(blogs.row.title, 'News', 'nothing was written');
});

test('an absurdly long title is refused, and says how long is too long', async () => {
  await assert.rejects(
    () => service(store(), translationPort()).rename('blg_1', 1, 'x'.repeat(300), PUBLISHER),
    (error) =>
      error.status === 422 && error.reason === 'blog.title.tooLong' && error.params.max === 255,
  );
});

test('renaming marks the translation for review', async () => {
  /**
   * The rule every other entity follows, on the one field a blog has: a French
   * title describing a blog that has since been renamed is precisely what the
   * badge exists to say.
   */
  const port = translationPort();
  await service(store(), port).rename('blg_1', 1, 'Journal', PUBLISHER);

  assert.deepEqual(port.outdated, ['title']);
});

test('a rename that changes nothing leaves the badge alone', async () => {
  const port = translationPort();
  await service(store(), port).rename('blg_1', 1, 'News', PUBLISHER);

  assert.deepEqual(port.outdated, []);
});

test('the panel offers the title AND the handle (B62-004)', async () => {
  /**
   * `Blog` declares both translatable and the handle was withheld from Batch
   * 55 to Batch 62, because it is not only this blog's address — it is the
   * first segment of every post address underneath. It is offered from Batch
   * 63, with the router, the canonicals, the blog sitemap, the article-router
   * update and the rename fan-out that keeps those post addresses alive.
   */
  const answer = await service(store(), translationPort()).translationsFor('blg_1');

  assert.deepEqual(
    answer.entries.map((entry) => entry.field),
    ['title', 'handle'],
  );
  assert.equal(answer.entries[0].source, 'News');
  assert.equal(answer.entries[1].source, 'news', 'the handle’s source is the blog’s own');
  assert.equal(answer.locale, 'fr-CA');
});

test('a store with one language gets the honest empty answer', async () => {
  const answer = await service(store(), translationPort(), ['en']).translationsFor('blg_1');

  assert.equal(answer.locale, null);
  assert.deepEqual(answer.entries, []);
});

test('a saved title comes back, and a blank clears it', async () => {
  const port = translationPort();
  const blogs = service(store(), port);

  await blogs.saveTranslations('blg_1', 'fr-CA', { title: 'Le Journal' }, PUBLISHER);
  assert.equal((await blogs.translationsFor('blg_1', 'fr-CA')).entries[0].value, 'Le Journal');

  await blogs.saveTranslations('blg_1', 'fr-CA', { title: '  ' }, PUBLISHER);
  assert.equal(port.rows['fr-CA'].title, undefined, 'cleared, not stored as an empty string');
});
