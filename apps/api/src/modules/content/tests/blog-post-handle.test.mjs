/**
 * Content · tests/blog-post-handle.test.mjs
 * Creating a post whose handle is already taken.
 *
 * `blog_posts` is unique on `(store_id, handle)`. Create inserted the slug
 * as-is, so a second post with the same title — or an explicit handle already
 * in use — hit the unique index and the transport answered 500. Pages already
 * suffix; posts now do the same, because two posts named alike is normal.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { BlogPostService } from '../../../../dist/modules/content/application/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const BLOG = { id: 'blg_1', title: 'News', handle: 'news', commentPolicy: 'moderated', version: 1 };

function postStore(initial = []) {
  const rows = [...initial];
  return {
    rows,
    list: async () => ({ nodes: [...rows], pageInfo: {} }),
    findById: async (id) => rows.find((row) => row.id === id) ?? null,
    insert: async (entity) => {
      if (rows.some((row) => row.handle === entity.handle)) {
        throw new Error(`duplicate handle ${entity.handle}`);
      }
      rows.push(entity);
      return entity;
    },
    update: async (entity) => entity,
    takenHandles: async (prefix) =>
      new Set(rows.map((row) => row.handle).filter((handle) => handle.startsWith(prefix))),
  };
}

const blogs = {
  list: async () => ({ nodes: [BLOG], pageInfo: {} }),
  findById: async (id) => (id === BLOG.id ? BLOG : null),
  insert: async (blog) => blog,
  update: async (blog) => blog,
  takenHandles: async () => new Set(),
};

test('a second post with the same title gets a free handle instead of colliding', async () => {
  const posts = postStore();
  const service = new BlogPostService(posts, blogs);

  const first = await service.create({ title: 'Live probe CMS', body: '<p>one</p>' }, PUBLISHER);
  const second = await service.create({ title: 'Live probe CMS', body: '<p>two</p>' }, PUBLISHER);

  assert.equal(first.handle, 'live-probe-cms');
  assert.equal(second.handle, 'live-probe-cms-2');
  assert.equal(posts.rows.length, 2);
});

test('an explicit handle already in use is suffixed rather than refused by the database', async () => {
  const posts = postStore([
    {
      id: 'bp_1',
      blogId: BLOG.id,
      title: 'Live probe CMS',
      handle: 'live-probe-cms',
      body: '<p>one</p>',
      excerpt: null,
      author: null,
      status: 'draft',
      publishedAt: null,
      version: 1,
    },
  ]);
  const service = new BlogPostService(posts, blogs);

  const created = await service.create({
    title: 'Another title',
    handle: 'live-probe-cms',
    body: '<p>two</p>',
  }, PUBLISHER);

  assert.equal(created.handle, 'live-probe-cms-2');
});

test('a free handle is kept exactly as asked', async () => {
  const posts = postStore();
  const service = new BlogPostService(posts, blogs);

  const created = await service.create({
    title: 'Care notes',
    handle: 'care-notes',
    body: '<p>ok</p>',
  }, PUBLISHER);

  assert.equal(created.handle, 'care-notes');
});
