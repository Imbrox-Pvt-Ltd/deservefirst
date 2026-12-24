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
  await ok('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'] });
});
after(async () => {
  await api?.stop();
  if (!skip) await dropWorktreeDatabase(SUFFIX);
});

const EMPTY = {
  'blog-theme': { blog: 'New writing will appear here.', tag: 'No posts with this tag.', collection: 'Nothing here yet.' },
  'seed-theme': { blog: 'Nothing published yet. New posts will appear here.', tag: 'Nothing published yet. New posts will appear here.', collection: 'Nothing in this collection yet.' },
};
test('a page past the end is an empty list that says so and leads back, in both themes', { skip }, async (t) => {
  await newBlog('short', ['care', 'linen']);
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: 'short_list', name: 'Short', displayNameKey: 'name',
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }], settings: { hasPages: true, address: 'short-list' },
  });
  // More than one, and fewer than a page: the numbers between used to show page one again.
  for (const name of ['Only one', 'Only two', 'Only three']) {
    await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name }, status: 'published' });
  }
  for (const [theme, words] of Object.entries(EMPTY)) {
    await owner.wear({}, theme);
    for (const [path, sentence, shown] of [
      ['/blogs/short', words.blog, 'About care'],
      ['/blogs/short/tagged/care', words.tag, 'About care'],
      ['/collections/all', words.collection, 'class="product'],
      ['/pages/short-list', 'Nothing has been published here yet.', 'Only one'],
    ]) {
      await t.test(`${theme} ${path}`, async () => {
        const first = await ask(shop, path);
        assert.equal(first.status, 200);
        assert.ok(first.body.includes(shown) && !first.body.includes('Back to the first page'), 'page one is as it was');
        for (const page of [2, 999]) {
          const { status, body } = await ask(shop, `${path}?page=${page}`);
          if (path === '/collections/all' && page === 2 && !body.includes(sentence)) continue;
          assert.equal(status, 200);
          const main = /<main[\s\S]*<\/main>/.exec(body)[0];
          assert.ok(main.includes(sentence), `${page}: ${main}`);
          assert.match(main, new RegExp(`<a href="${path}">Back to the first page</a>`));
          assert.doesNotMatch(main, /[?]page=/);
        }
      });
    }
    const french = await ask(shop, '/fr-fr/blogs/short?page=999');
    assert.match(french.body, /<a href="\/fr-fr\/blogs\/short">Retour à la première page<\/a>/);
  }
  assert.equal(await goes('/blogs/short?page=99999999999999999999'), 200);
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
