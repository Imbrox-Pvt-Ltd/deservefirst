/**
 * Content · tests/blog-api.test.mjs
 * What a save of a post or a blog promises: one winner, clean text, a date read
 * on the shop's clock, and an announcement that says what moved.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BlogPostService, BlogService, PageService } from '../../../../dist/modules/content/application/index.js';
import { cleanTags, publishMoment } from '../../../../dist/modules/content/domain/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

/** Rows in memory, with the one property the repository promises: a version check. */
function table(rows) {
  const held = new Map(rows.map((row) => [row.id, row]));
  return {
    held,
    findById: async (id) => held.get(id) ?? null,
    list: async () => ({ nodes: [...held.values()], pageInfo: {} }),
    takenHandles: async (base) =>
      new Set([...held.values()].map((row) => row.handle).filter((h) => h.startsWith(base))),
    insert: async (row) => (held.set(row.id, row), row),
    update: async (row, expected) => {
      if (held.get(row.id)?.version !== expected) {
        throw Object.assign(new Error('stale'), { name: 'StaleWriteError' });
      }
      held.set(row.id, row);
      return row;
    },
    softDelete: async (id) => void held.delete(id),
    idsIn: async (blogId) => [...held.values()].filter((r) => r.blogId === blogId).map((r) => r.id),
    countIn: async (blogId) => [...held.values()].filter((r) => r.blogId === blogId).length,
  };
}

const NOW = new Date('2026-03-01T12:00:00Z');
const row = (more = {}) => ({
  id: 'p1', blogId: 'b1', title: 'One', handle: 'one', body: '<p>x</p>', excerpt: null,
  author: null, status: 'draft', publishedAt: null, version: 1, ...more,
});

function build(rows = [row()]) {
  const posts = table(rows);
  const blogs = table([
    { id: 'b1', title: 'News', handle: 'news', commentPolicy: 'closed', version: 1 },
    { id: 'b2', title: 'Notes', handle: 'notes', commentPolicy: 'closed', version: 1 },
  ]);
  const sent = [];
  const tags = new Map();
  const versions = [];
  const toolkit = {
    emit: async (type, payload) => void sent.push({ type, payload }),
    recordTimeline: async () => {},
  };
  const service = new BlogPostService(posts, blogs, undefined, undefined, undefined, undefined, {
    toolkit,
    now: () => NOW,
    tags: {

      forOwners: async (ids) => new Map(ids.map((id) => [id, tags.get(id) ?? []])),
      replace: async (id, next) => void tags.set(id, next),
      all: async () => [...new Set([...tags.values()].flat())],
    },
    revisions: {
      append: async (entry) => void versions.push({ id: `v${versions.length}`, ...entry }),
      list: async () => versions,
      find: async (_id, revisionId) => versions.find((entry) => entry.id === revisionId) ?? null,
    },
    staff: { nameOf: async (id) => (id === 'u1' ? 'Ada' : null), list: async () => [] },
    imageOf: async () => null,
  });
  const blogService = new BlogService(blogs, undefined, undefined, undefined, undefined, {
    toolkit,
    remove: (id) => blogs.softDelete(id),
    posts: service,
  });
  return { service, blogService, posts, blogs, sent, tags, versions };
}

test('the second of two saves is refused by name, and changes nothing', async () => {
  const { service, posts } = build();
  await service.save('p1', 1, { title: 'First' }, PUBLISHER);
  await assert.rejects(
    () => service.save('p1', 1, { title: 'Second' }, PUBLISHER),
    (error) => error.status === 409 && error.reason === 'blogPost.conflict' && error.params.current === 2,
  );
  assert.equal(posts.held.get('p1').title, 'First');
});

test('a rename and a move are announced with both halves of the old address', async () => {
  const { service, sent } = build();
  await service.save('p1', 1, { handle: 'two', blogId: 'b2', createRedirect: false }, PUBLISHER);
  const { payload } = sent.find((event) => event.type === 'content.blog_post.updated');
  assert.deepEqual(
    [payload.previousHandle, payload.handle, payload.previousBlogId, payload.blogId, payload.createRedirect],
    ['one', 'two', 'b1', 'b2', false],
  );
});

test('a redirect is asked for unless a post says no, and only when a blog says yes', async () => {
  const { service, blogService, sent } = build();
  await service.save('p1', 1, { handle: 'two' }, PUBLISHER);
  await blogService.update('b1', 1, { handle: 'journal' }, PUBLISHER);
  await blogService.update('b2', 1, { handle: 'memos', createRedirect: true, createPostRedirects: true }, PUBLISHER);
  const [post, silent, asked] = sent.filter((event) => event.type.endsWith('.updated')).map((e) => e.payload);
  assert.equal(post.createRedirect, true);
  assert.deepEqual([silent.createRedirect, silent.createPostRedirects], [false, false]);
  assert.deepEqual(
    [asked.previousHandle, asked.handle, asked.createRedirect, asked.createPostRedirects],
    ['notes', 'memos', true, true],
  );
});

test('a blog with posts is refused with their count, and goes once they have moved', async () => {
  const { blogService, blogs, posts } = build();
  await assert.rejects(
    () => blogService.delete('b1', {}, PUBLISHER),
    (error) => error.status === 409 && error.reason === 'blog.delete.hasPost' && error.params.count === 1,
  );
  assert.ok(blogs.held.has('b1'));
  await blogService.delete('b1', { moveTo: 'b2' }, PUBLISHER);
  assert.equal(blogs.held.has('b1'), false);
  assert.equal(posts.held.get('p1').blogId, 'b2');
});

test('publishing needs the right to publish, in one save and in many', async () => {
  const { service, posts } = build();
  const writer = { userId: 'u1', canPublish: false };
  await assert.rejects(() => service.save('p1', 1, { status: 'published' }, writer), { status: 403 });
  const result = await service.bulk('publish', ['p1'], [], writer);
  assert.equal(result.failed[0].reason, 'access.denied.permissionMissing');
  assert.equal(posts.held.get('p1').status, 'draft');
});

test('a bulk action answers for each post', async () => {
  const { service, tags } = build([row(), row({ id: 'p2', handle: 'two' })]);
  const added = await service.bulk('add_tags', ['p1', 'missing', 'p2'], ['Linen', 'linen'], PUBLISHER);
  assert.deepEqual(added.succeeded, ['p1', 'p2']);
  assert.equal(added.failed[0].id, 'missing');
  assert.deepEqual(tags.get('p1'), ['Linen']);
  await service.bulk('remove_tags', ['p1'], ['LINEN'], PUBLISHER);
  assert.deepEqual(tags.get('p1'), []);
});

test('an account from elsewhere cannot be named as the author', async () => {
  const { service } = build();
  await assert.rejects(() => service.save('p1', 1, { authorUserId: 'stranger' }, PUBLISHER), {
    reason: 'blogPost.author.unknown',
  });
});

test('restoring an old version cleans what that version held', async () => {
  const { service, versions } = build();
  versions.push({
    id: 'old', postVersion: 1, title: 'Old', excerpt: null,
    body: '<p style="color:#f00">x</p><script>alert(1)</script>',
  });
  const restored = await service.restoreRevision('p1', 'old', PUBLISHER);
  assert.match(restored.body, /color: #ff0000/);
  assert.doesNotMatch(restored.body, /script/);
});

test('three saves of the same text store the same text', async () => {
  const { service } = build();
  let post = await service.save('p1', 1, { body: '<p>A &amp; B</p>', excerpt: '<p>A & B</p>' }, PUBLISHER);
  for (let turn = 0; turn < 3; turn += 1) {
    post = await service.save('p1', post.version, { body: post.body, excerpt: post.excerpt }, PUBLISHER);
  }
  assert.deepEqual([post.body, post.excerpt], ['<p>A &amp; B</p>', '<p>A &amp; B</p>']);
});

test('a scheduled post waits to be announced; one published now is not announced twice', async () => {
  const { service, posts, sent } = build();
  const later = await service.save('p1', 1, {
    status: 'published', publishedAt: new Date('2026-03-02T12:00:00Z'),
  }, PUBLISHER);
  assert.equal(posts.held.get('p1').announcedAt, null);
  assert.equal(sent.some((event) => event.type === 'content.blog_post.published'), false);
  await service.save('p1', later.version, { publishedAt: NOW }, PUBLISHER);
  assert.deepEqual(posts.held.get('p1').announcedAt, NOW);
});

test('a time with no offset is the clock on the shop wall', () => {
  assert.equal(publishMoment('2026-07-01T09:00', 'America/New_York').toISOString(), '2026-07-01T13:00:00.000Z');
  assert.equal(publishMoment('2026-01-01T09:00', 'America/New_York').toISOString(), '2026-01-01T14:00:00.000Z');
  assert.equal(publishMoment('2026-07-01T09:00Z', 'America/New_York').toISOString(), '2026-07-01T09:00:00.000Z');
  // 02:30 does not exist on this night.
  assert.equal(publishMoment('2026-03-08T02:30', 'America/New_York').toISOString(), '2026-03-08T07:30:00.000Z');
  assert.throws(() => publishMoment('soon', 'UTC'), { reason: 'content.publishDate.invalid' });
});

test('tags: 250 of 255 characters, and capitals make no difference', () => {
  assert.deepEqual(cleanTags(['News', ' news ', '']), ['News']);
  assert.equal(cleanTags(Array.from({ length: 250 }, (_, n) => `t${n}`)).length, 250);
  assert.throws(() => cleanTags(Array.from({ length: 251 }, (_, n) => `t${n}`)), { reason: 'blogPost.tags.tooMany' });
  assert.throws(() => cleanTags(['x'.repeat(256)]), { reason: 'blogPost.tag.tooLong' });
});

test('a page moved without a redirect leaves none', async () => {
  const written = [];
  const pages = table([{ id: 'g1', title: 'About', handle: 'about', body: '', status: 'draft', publishedAt: null, scheduledAt: null, templateSuffix: null, version: 1 }]);
  const service = new PageService(
    pages,
    { newId: () => 'x', slugify: (v) => v, disambiguate: (v) => v, recordTimeline: async () => {}, emit: async () => {} },
    undefined,
    { record: async (redirect) => void written.push(redirect) },
  );
  await service.update('g1', 1, { handle: 'who', createRedirect: false }, undefined, PUBLISHER);
  assert.equal(written.length, 0);
  await service.update('g1', 2, { handle: 'us' }, undefined, PUBLISHER);
  assert.equal(written.length, 1);
});

test('a comment count is read once per blog, and absent where nothing counts', async () => {
  const { service: without } = build();
  assert.equal('commentsCount' in (await without.record('p1')), false);

  const asked = [];
  const posts = table([row(), row({ id: 'p2', handle: 'two' }), row({ id: 'p3', handle: 'three', blogId: 'b2' })]);
  const service = new BlogPostService(posts, table([]), undefined, undefined, undefined, undefined, {
    comments: {
      publishedCounts: async (blogId) => (asked.push(blogId), new Map(blogId === 'b1' ? [['p1', 4]] : [])),
    },
  });
  const { nodes } = await service.listRecords({});
  assert.deepEqual(nodes.map((post) => post.commentsCount), [4, 0, 0]);
  assert.deepEqual(asked, ['b1', 'b2']);
});

test('deleting a page or a post is announced, drafts included', async () => {
  const { service, sent } = build();
  await service.delete('p1', PUBLISHER);
  const post = sent.find((event) => event.type === 'content.blog_post.deleted').payload;
  assert.deepEqual([post.postId, post.handle, post.blogId, post.wasVisible], ['p1', 'one', 'b1', false]);

  const events = [];
  const pages = new PageService(
    table([{ id: 'g1', title: 'About', handle: 'about', body: '', status: 'draft', version: 1 }]),
    { emit: async (type, payload) => void events.push({ type, payload }), recordTimeline: async () => {} },
  );
  await pages.delete('g1', PUBLISHER);
  assert.deepEqual(events, [
    { type: 'content.page.deleted', payload: { pageId: 'g1', handle: 'about', wasVisible: false } },
  ]);
});

const LATER = new Date('2026-04-01T09:00:00Z');

test('hiding a scheduled page takes its schedule away, and hiding a scheduled post does too', async () => {
  const pages = table([row({ id: 'g1', scheduledAt: LATER, version: 3 }), row({ id: 'g2', scheduledAt: null })]);
  const service = new PageService(pages, { emit: async () => {}, recordTimeline: async () => {}, now: () => NOW });
  const result = await service.bulk('unpublish', ['g1', 'g2'], PUBLISHER);
  assert.deepEqual([result.succeeded, result.failed], [['g1', 'g2'], []]);
  assert.deepEqual([pages.held.get('g1').status, pages.held.get('g1').scheduledAt], ['draft', null]);
  assert.equal(pages.held.get('g2').version, 1, 'a page with nothing to undo is not written');

  // A scheduled post is `published` with a date to come; hidden, it keeps neither.
  const { service: posts, posts: held } = build([row({ status: 'published', publishedAt: LATER })]);
  await posts.bulk('unpublish', ['p1'], [], PUBLISHER);
  assert.deepEqual([held.held.get('p1').status, held.held.get('p1').publishedAt], ['draft', null]);
});

test('restoring a version never publishes a post and never moves its date', async () => {
  for (const [status, publishedAt] of [
    ['draft', null],
    ['published', LATER],
    ['published', new Date('2026-01-01T00:00:00Z')],
  ]) {
    const { service, posts, versions } = build([row({ status, publishedAt, handle: 'kept' })]);
    versions.push({ id: 'old', postId: 'p1', postVersion: 1, title: 'Before', body: '<p>before</p>', excerpt: null });
    const writer = { userId: 'u1', canPublish: false };
    // Wording put back on the site is wording published.
    if (status === 'published') {
      await assert.rejects(service.restoreRevision('p1', 'old', writer), { status: 403 });
    }
    const restored = await service.restoreRevision('p1', 'old', status === 'draft' ? writer : PUBLISHER);
    assert.equal(restored.title, 'Before');
    const now = posts.held.get('p1');
    assert.deepEqual([now.status, now.publishedAt, now.handle], [status, publishedAt, 'kept']);
  }
});

test('an excerpt keeps what the editor offers it, and still nothing that runs', async () => {
  const { service, posts } = build();
  await service.save('p1', 1, {
    excerpt: '<p style="text-align: center"><span style="color: #ff0000">a</span></p><script>x</script>',
  }, PUBLISHER);
  assert.equal(
    posts.held.get('p1').excerpt,
    '<p style="text-align: center"><span style="color: #ff0000">a</span></p>',
  );
});

/** The editor's own refusal, whichever way the request came. */
const empty = (error) => error.field === 'body' && error.status === 422 && error.reason === 'cms.body.required';

test('a post with nothing in it is not made visible: create, save, schedule, bulk or restore', async () => {
  const { service, posts, versions } = build([
    row({ body: '<p><br></p>' }),
    row({ id: 'p2', handle: 'two', body: '<p><img src="/a.png" alt=""></p>' }),
    row({ id: 'p3', handle: 'three', body: '', status: 'published', publishedAt: NOW }),
    row({ id: 'p4', handle: 'four', status: 'published', publishedAt: NOW }),
    row({ id: 'p5', handle: 'five', body: '', image: { fileId: 'f1', url: '/a.png', alt: '' } }),
  ]);
  await assert.rejects(service.create({ title: 'New', body: '<p>&nbsp;</p>', status: 'published' }, PUBLISHER), empty);
  await assert.rejects(service.save('p1', 1, { status: 'published' }, PUBLISHER), empty);
  await assert.rejects(
    service.save('p1', 1, { status: 'published', publishedAt: new Date('2026-04-01T00:00:00Z') }, PUBLISHER),
    empty,
  );
  await assert.rejects(service.save('p4', 1, { body: '' }, PUBLISHER), empty);

  const { succeeded, failed } = await service.bulk('publish', ['p1', 'p2', 'p5'], [], PUBLISHER);
  assert.deepEqual(succeeded, ['p2', 'p5'], 'a picture is something to see, in the text or above it');
  await assert.rejects(service.save('p5', 2, { image: null }, PUBLISHER), empty);
  assert.deepEqual(failed.map(({ id, reason }) => [id, reason]), [['p1', 'cms.body.required']]);

  // One that was already out there empty can still be renamed, and hidden.
  await service.save('p3', 1, { title: 'Renamed' }, PUBLISHER);
  assert.equal(posts.held.get('p3').status, 'published');
  await service.save('p3', 2, { status: 'draft' }, PUBLISHER);
  await assert.rejects(service.save('p3', 3, { status: 'published' }, PUBLISHER), empty);

  // An empty version cannot be put back in front of readers either.
  versions.push({ id: 'old', title: 'Old', body: '', excerpt: null, postVersion: 1 });
  await assert.rejects(service.restoreRevision('p4', 'old', PUBLISHER), empty);
});

test('a page follows the same rule', async () => {
  const pages = table([{
    id: 'g1', title: 'About', handle: 'about', body: '<p></p>', status: 'draft',
    templateSuffix: null, publishedAt: null, scheduledAt: null, version: 1,
  }]);
  const service = new PageService(pages, {
    now: () => NOW, emit: async () => {}, recordTimeline: async () => {},
  });
  await assert.rejects(service.setStatus('g1', 1, 'published', PUBLISHER), empty);
  await assert.rejects(service.schedule('g1', 1, new Date('2030-01-01T00:00:00Z'), PUBLISHER), empty);
  assert.equal((await service.bulk('publish', ['g1'], PUBLISHER)).failed[0].reason, 'cms.body.required');
  // One drawn by a template of its own has something to show.
  pages.held.get('g1').templateSuffix = 'landing';
  assert.equal((await service.setStatus('g1', pages.held.get('g1').version, 'published', PUBLISHER)).status, 'published');
});
