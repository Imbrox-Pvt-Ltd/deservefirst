/**
 * Content · tests/blog-post-translations.test.mjs
 * A post's ADDRESS in the store's other languages (**B61-004**).
 *
 * An article is the only entity that is ALL copy, so it is the one a merchant
 * is most likely to translate — and its address is the only one on this
 * platform with TWO handles in it: `/blogs/{blog}/{post}`.
 *
 * **The dual-handle decision, from the writing side.** Only the post segment
 * translates. A blog offers `title` and nothing else (`BLOG_TRANSLATABLE_FIELDS`),
 * so a translated blog handle cannot exist — core refuses any field outside an
 * entity's list — and the redirect a post rename records therefore keeps the
 * SAME blog segment on both sides of the rule. This file pins that, and pins
 * the case the second handle creates: a post whose blog is gone has no address
 * at all, so it records nothing rather than writing a rule about `undefined`.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BLOG_POST_TRANSLATABLE_FIELDS,
  BLOG_TRANSLATABLE_FIELDS,
  BlogPostService,
  BlogService,
} from '../../../../dist/modules/content/application/index.js';
import { contentManifest } from '../../../../dist/modules/content/content.manifest.js';

const POST = {
  id: 'bp_1',
  blogId: 'blg_1',
  title: 'Caring for linen',
  handle: 'caring-for-linen',
  body: '<p>Wash cool.</p>',
  excerpt: 'Wash cool.',
  author: null,
  status: 'published',
  publishedAt: new Date('2026-01-01T00:00:00Z'),
  version: 1,
};

const BLOG = { id: 'blg_1', title: 'News', handle: 'news', commentPolicy: 'moderated', version: 1 };

const store = (rows) => ({
  list: async () => ({ nodes: Object.values(rows), pageInfo: {} }),
  findById: async (id) => rows[id] ?? null,
  insert: async (entity) => entity,
  update: async (entity) => entity,
  takenHandles: async () => new Set(),
});

function translationPort(initial = {}) {
  const rows = { ...initial };
  const outdated = [];
  return {
    rows,
    outdated,
    forOwner: async (_ownerId, locale) => ({ ...(rows[locale] ?? {}) }),
    save: async (_ownerId, locale, field, value) => {
      rows[locale] = { ...(rows[locale] ?? {}), [field]: { value, outdated: false } };
    },
    clear: async (_ownerId, locale, field) => {
      const held = { ...(rows[locale] ?? {}) };
      delete held[field];
      rows[locale] = held;
    },
    markOutdated: async (_ownerId, fields) => {
      outdated.push(...fields);
    },
  };
}

const postWith = (port, { locales = ['en-US', 'fr-CA'], blogs = { [BLOG.id]: BLOG }, recordRedirect } = {}) =>
  new BlogPostService(
    store({ [POST.id]: POST }),
    store(blogs),
    undefined,
    port,
    async () => locales,
    recordRedirect,
  );

// --- what the panel offers ---------------------------------------------------

test('the panel offers the ADDRESS again, alongside the copy', async () => {
  const answer = await postWith(translationPort()).translationsFor('bp_1');

  assert.deepEqual(
    answer.entries.map((entry) => entry.field),
    ['title', 'handle', 'body', 'excerpt'],
  );
  assert.equal(answer.locale, 'fr-CA');
});

test('the fields offered are the ones the manifest declares', async () => {
  const declared = contentManifest.entities.find((entity) => entity.name === 'BlogPost')
    .translatableFields;

  assert.deepEqual([...BLOG_POST_TRANSLATABLE_FIELDS].sort(), [...declared].sort());
});

test('a BLOG still offers only its title — which is what closes case 2', async () => {
  /**
   * The load-bearing assertion of the dual-handle decision. "Only the blog
   * handle is translated" is not a state this platform can be in: the field is
   * not on the blog's list, and core refuses anything outside it. If a future
   * batch adds `handle` here, the article router has to gain a second lookup
   * in the same change — this test is where that conversation starts.
   */
  assert.deepEqual([...BLOG_TRANSLATABLE_FIELDS], ['title']);

  const blogs = new BlogService(store({ [BLOG.id]: BLOG }), translationPort(), async () => [
    'en-US',
    'fr-CA',
  ]);
  const answer = await blogs.translationsFor('blg_1');

  assert.deepEqual(
    answer.entries.map((entry) => entry.field),
    ['title'],
  );
});

test('a blog handle cannot be translated even by asking directly', async () => {
  /**
   * The panel is a screen; this is the rule underneath it. Case 2 is closed by
   * core's own refusal, with a key a screen can translate (§4.9.4).
   */
  const port = translationPort();
  const blogs = new BlogService(store({ [BLOG.id]: BLOG }), port, async () => ['en-US', 'fr-CA']);

  await assert.rejects(
    () => blogs.saveTranslations('blg_1', 'fr-CA', { handle: 'nouvelles' }),
    (error) => error.status === 422 && error.reason === 'translation.field.notTranslatable',
  );
  assert.deepEqual(port.rows, {}, 'and nothing was written');
});

test('the source column is the POST’s own words', async () => {
  const answer = await postWith(translationPort()).translationsFor('bp_1');
  const source = Object.fromEntries(answer.entries.map((entry) => [entry.field, entry.source]));

  assert.equal(source.title, 'Caring for linen');
  assert.equal(source.handle, 'caring-for-linen');
});

test('a store with one language gets the honest empty answer', async () => {
  const answer = await postWith(translationPort(), { locales: ['en-US'] }).translationsFor('bp_1');

  assert.equal(answer.locale, null);
  assert.deepEqual(answer.entries, []);
});

// --- a translated address moves like an address (B61-004) --------------------

test('correcting a translated handle leaves a redirect, under the SAME blog', async () => {
  /**
   * Case 1 as a rule: `news` on both sides, because the blog segment does not
   * translate. A rule whose two sides disagreed about the container would send
   * a French reader to a URL that does not exist.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancien-article', outdated: false } },
  });
  const recorded = [];
  await postWith(port, {
    recordRedirect: async (from, to) => {
      recorded.push({ from, to });
    },
  }).saveTranslations('bp_1', 'fr-CA', { handle: 'prendre-soin-du-lin' });

  assert.deepEqual(recorded, [
    {
      from: '/fr-ca/blogs/news/ancien-article',
      to: '/fr-ca/blogs/news/prendre-soin-du-lin',
    },
  ]);
});

test('translating a handle for the FIRST time records nothing', async () => {
  const recorded = [];
  await postWith(translationPort(), {
    recordRedirect: async (from, to) => {
      recorded.push({ from, to });
    },
  }).saveTranslations('bp_1', 'fr-CA', { handle: 'prendre-soin-du-lin' });

  assert.deepEqual(recorded, []);
});

test('clearing a translated handle records nothing either', async () => {
  const port = translationPort({
    'fr-CA': { handle: { value: 'prendre-soin-du-lin', outdated: false } },
  });
  const recorded = [];
  await postWith(port, {
    recordRedirect: async (from, to) => {
      recorded.push({ from, to });
    },
  }).saveTranslations('bp_1', 'fr-CA', { handle: '  ' });

  assert.deepEqual(recorded, []);
  assert.equal(port.rows['fr-CA'].handle, undefined, 'cleared, not stored as an empty string');
});

test('translating only the body leaves the address alone', async () => {
  const port = translationPort({
    'fr-CA': { handle: { value: 'prendre-soin-du-lin', outdated: false } },
  });
  const recorded = [];
  await postWith(port, {
    recordRedirect: async (from, to) => {
      recorded.push({ from, to });
    },
  }).saveTranslations('bp_1', 'fr-CA', { body: '<p>Lavez à froid.</p>' });

  assert.deepEqual(recorded, []);
  assert.equal(port.rows['fr-CA'].handle.value, 'prendre-soin-du-lin');
});

test('a post whose BLOG is gone records nothing, and still saves', async () => {
  /**
   * The case the second handle creates. `storefrontPath` already treats an
   * orphaned post as having no URL; a redirect built from a missing blog would
   * be a rule containing the word `undefined`, pointing nowhere, forever.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancien-article', outdated: false } },
  });
  const recorded = [];
  const saved = await postWith(port, {
    blogs: {},
    recordRedirect: async (from, to) => {
      recorded.push({ from, to });
    },
  }).saveTranslations('bp_1', 'fr-CA', { handle: 'prendre-soin-du-lin' });

  assert.deepEqual(recorded, []);
  assert.equal(
    saved.entries.find((entry) => entry.field === 'handle').value,
    'prendre-soin-du-lin',
    'the translation still lands',
  );
});

test('the prefix is the one lowercase spelling the storefront serves', async () => {
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancien', outdated: false } },
  });
  const recorded = [];
  await postWith(port, {
    recordRedirect: async (from, to) => {
      recorded.push({ from, to });
    },
  }).saveTranslations('bp_1', 'fr-CA', { handle: 'nouveau' });

  assert.ok(
    recorded.every((rule) => rule.from.startsWith('/fr-ca/') && rule.to.startsWith('/fr-ca/')),
    JSON.stringify(recorded),
  );
});

test('a language the store does not publish in is refused, and writes nothing', async () => {
  const port = translationPort();

  await assert.rejects(
    () => postWith(port).saveTranslations('bp_1', 'de-DE', { handle: 'leinen-pflege' }),
    (error) => error.status === 422 && error.reason === 'translation.locale.notPublished',
  );
  assert.deepEqual(port.rows, {}, 'refused before anything was stored');
});
