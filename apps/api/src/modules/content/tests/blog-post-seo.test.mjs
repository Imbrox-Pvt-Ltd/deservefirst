/**
 * Content · tests/blog-post-seo.test.mjs
 * A blog post's search listing, and the URL its preview claims.
 *
 * **B42-003.** An article is the entity a merchant is most likely to write a
 * meta description FOR — its title is a headline rather than a name, and the
 * snippet is what decides whether anybody clicks. `blog_posts_seo` has been
 * provisioned and read by the storefront since Batch 41 with nothing able to
 * write to it.
 *
 * The `storefrontPath` tests are here because a preview that shows a URL the
 * storefront does not serve is worse than showing none: it tells a merchant
 * their post lives somewhere it does not, and they will link to it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_SEO } from '../../../../dist/core/entity-toolkit/index.js';
import { BlogPostService } from '../../../../dist/modules/content/application/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const POST = {
  id: 'bp_1',
  blogId: 'blg_1',
  title: 'Caring for linen',
  handle: 'caring-for-linen',
  body: '<p>How to keep linen looking new.</p>',
  excerpt: null,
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

function seoPort() {
  const rows = new Map();
  return {
    rows,
    get: async (ownerId) => rows.get(ownerId) ?? EMPTY_SEO,
    put: async (ownerId, fields) => {
      rows.set(ownerId, fields);
    },
  };
}

const fields = (over = {}) => ({
  title: 'How to care for linen so it lasts',
  description: 'Wash cool, skip the dryer, and let the creases be part of it.',
  canonicalUrl: null,
  ogImageUrl: null,
  noIndex: false,
  noFollow: false,
  ...over,
});

const service = (port) =>
  new BlogPostService(store({ [POST.id]: POST }), store({ [BLOG.id]: BLOG }), port);

test('a saved listing is stored against the post', async () => {
  const port = seoPort();
  const saved = await service(port).saveSeo(POST.id, fields(), PUBLISHER);

  assert.equal(saved.title, 'How to care for linen so it lasts');
  assert.equal(
    port.rows.get(POST.id)?.description,
    'Wash cool, skip the dryer, and let the creases be part of it.',
  );
});

test('a post with no listing reads as empty, not as null', async () => {
  assert.deepEqual(await service(seoPort()).seoFor(POST.id), EMPTY_SEO);
});

test('a post that is not this store’s is refused before its listing is touched', async () => {
  /**
   * The store predicate is the repository's — these stores are per store —
   * but the ORDER is this service's, and it is the same order products,
   * pages and collections use: prove the post exists here before touching a
   * satellite table keyed by a guessable owner id.
   */
  const port = seoPort();
  const blog = service(port);

  await assert.rejects(() => blog.seoFor('bp_somebody_else'));
  await assert.rejects(() => blog.saveSeo('bp_somebody_else', fields(), PUBLISHER));
  assert.equal(port.rows.size, 0, 'nothing was written for a post we do not own');
});

test('a service with nowhere to save REFUSES rather than reporting success', async () => {
  await assert.rejects(
    () => service(undefined).saveSeo(POST.id, fields(), PUBLISHER),
    (error) => error.status === 500,
  );
});

test('the preview URL is the path the storefront actually serves', async () => {
  /**
   * `/blogs/{blog}/{post}` — the blog's handle, not the post's blog id, and not
   * a guessed `/articles/` prefix. This is why the path is built by the
   * service: only it has the blog store.
   */
  assert.equal(await service(seoPort()).storefrontPath(POST), '/blogs/news/caring-for-linen');
});

test('a post whose blog has gone still previews a path', async () => {
  /**
   * Orphaned rather than throwing. The preview is advisory — a merchant
   * tuning a description for a post whose blog was deleted should still see
   * their words, and a 500 from a preview would be the platform refusing to
   * show a snippet because of an unrelated data problem.
   */
  const orphan = new BlogPostService(store({ [POST.id]: POST }), store({}), seoPort());
  assert.equal(await orphan.storefrontPath(POST), '/blogs/caring-for-linen');
});
