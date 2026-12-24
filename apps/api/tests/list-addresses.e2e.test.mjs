/**
 * apps/api · tests/list-addresses.e2e.test.mjs
 * Where a blog's lists are: narrowed to a tag, page by page, and after the blog
 * was renamed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { dropWorktreeDatabase } from './stack.mjs';

const SUFFIX = '_lists';
const shop = 'acme-us.localhost';
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let owner;

const ok = async (method, path, body) => {
  const answer = await owner.admin(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const goes = async (path) => {
  const { status, headers } = await ask(shop, path);
  return headers.location ? `${status} ${headers.location}` : status;
};
const newBlog = async (handle, tags) => {
  const blog = await ok('POST', '/content/blogs', { title: handle, handle });
  for (const tag of tags) {
    await ok('POST', '/content/blog_posts', { title: `About ${tag}`, blogId: blog.id, tags: [tag], body: '<p>Text</p>', status: 'published' });
  }
  return blog;
};

before(async () => {
  if (skip) return;
  api = await startOwnApi(SUFFIX, {});
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: 'seed-store-us' });
  // A copied schema may wear an older starter theme, whose lists have no pages.
  await owner.wear({});
});
after(async () => {
  await api?.stop();
  if (!skip) await dropWorktreeDatabase(SUFFIX);
});

test('a page after the last is no page, and the last one is', { skip }, async () => {
  await newBlog('short', ['care', 'linen']);
  assert.equal(await goes('/blogs/short'), 200);
  assert.equal(await goes('/blogs/short?page=1'), 200);
  for (const path of ['/blogs/short?page=2', '/blogs/short?page=999', '/blogs/short/tagged/care?page=2']) {
    assert.equal(await goes(path), 404, path);
  }
  // Until the next save, from the kept pages.
  assert.equal(await goes('/blogs/short'), 200);
  assert.equal(await goes('/blogs/short?page=999'), 404);
});

test('a renamed blog takes its tag pages along', { skip }, async () => {
  const blog = await newBlog('before', ['care', 'été']);
  await ok('PATCH', `/content/blogs/${blog.id}`, { version: blog.version, handle: 'after', createRedirect: true });
  assert.equal(await goes('/blogs/before'), '301 /blogs/after');
  assert.equal(await goes('/blogs/before/tagged/care'), '301 /blogs/after/tagged/care');
  assert.equal(await goes('/blogs/before/tagged/%C3%A9t%C3%A9?utm=1'), '301 /blogs/after/tagged/%C3%A9t%C3%A9?utm=1');
  assert.equal(await goes('/blogs/after/tagged/care'), 200);
  // A tag nobody used on a blog that is here is not a page, and leads nowhere.
  assert.equal(await goes('/blogs/after/tagged/nothing'), 404);
  // A rule that leads somewhere else than to a blog has no tag pages there.
  await ok('POST', '/storefront/url-redirects', { from: '/blogs/closed', to: '/pages/about' });
  assert.equal(await goes('/blogs/closed/tagged/care'), 404);
});
