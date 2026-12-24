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

/** What a search engine reads about a page: in its head and beside it, and both the same. */
const indexed = ({ headers, body }) => {
  const own = /<link rel="canonical" href="https?:\/\/[^/]+([^"]*)"/.exec(body)?.[1];
  assert.equal(/^<https?:\/\/[^/]+([^>]*)>; rel="canonical"/.exec(headers.link)?.[1], own);
  return { robots: headers['x-robots-tag'], own, others: [...body.matchAll(/hreflang="[^"]*" href="[^"]*page=/g)].length };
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
  for (const theme of ['blog-theme', 'seed-theme']) {
    await owner.wear({}, theme);
    for (const [path, shown] of [
      ['/blogs/short', 'About care'],
      ['/blogs/short/tagged/care', 'About care'],
      ['/collections/all', 'class="product'],
      ['/pages/short-list', 'Only one'],
    ]) {
      await t.test(`${theme} ${path}`, async () => {
        const first = await ask(shop, path);
        assert.equal(first.status, 200);
        assert.equal(indexed(first).robots, undefined);
        assert.ok(first.body.includes(shown) && !first.body.includes('Back to the first page'), 'page one is as it was');
        for (const page of [2, 999]) {
          const { status, headers, body } = await ask(shop, `${path}?page=${page}`);
          if (path === '/collections/all' && page === 2 && !body.includes('There is nothing on this page.')) continue;
          assert.equal(status, 200);
          const main = /<main[\s\S]*<\/main>/.exec(body)[0];
          assert.ok(main.includes('There is nothing on this page.'), `${page}: ${main}`);
          assert.doesNotMatch(main, /appear here|Nothing (?:here|in this|published|has been)|No posts/);
          assert.match(main, new RegExp(`<a href="${path}">Back to the first page</a>`));
          assert.doesNotMatch(main, /[?]page=/);
          assert.deepEqual(indexed({ headers, body }), { robots: 'noindex, follow', own: path.replace('/tagged/care', ''), others: 0 });
        }
      });
    }
    const french = await ask(shop, '/fr-fr/blogs/short?page=999');
    assert.match(french.body, /Il n’y a rien sur cette page\./);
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

test('page two of a list is a page of its own, whatever a smaller list beside it reaches', { skip }, async () => {
  const blog = await newBlog('long', Array.from({ length: 9 }, (_, index) => `t${index}`));
  await newBlog('small', ['one']);
  const beside = "{% paginate blogs.small.articles by 1 %}{{ paginate.pages }}{% endpaginate %}";
  for (const theme of ['blog-theme', 'seed-theme']) {
    const [file, size] = theme === 'blog-theme' ? ['sections/main-blog.liquid', /by page_size/] : ['templates/blog.liquid', /by \d+/];
    await owner.wear({ [file]: (source) => source.replace(size, 'by 4').replace('{% paginate', `${beside}{% paginate`) }, theme);
    for (const [page, robots, own] of [[1, undefined, ''], [2, undefined, '?page=2'], [3, undefined, '?page=3'], [4, 'noindex, follow', '']]) {
      const answer = await ask(shop, `/blogs/${blog.handle}${page > 1 ? `?page=${page}` : ''}`);
      assert.deepEqual([indexed(answer).robots, indexed(answer).own], [robots, `/blogs/long${own}`], `${theme} ${page}`);
    }
  }
});

test('a rule that names a language, or a whole address, is not given another language', { skip }, async () => {
  await newBlog('anse', ['sea']);
  for (const [from, to] of [
    ['/to-french', '/fr-fr/blogs/anse'], ['/to-english', '/en-us/blogs/anse'], ['/to-plain', '/blogs/anse'],
    ['/to-other', 'https://example.org/blogs/anse'], ['/to-query', '/fr-fr/blogs/anse?a=1'],
  ]) await ok('POST', '/storefront/url-redirects', { from, to });
  assert.equal(await goes('/to-french'), '301 /fr-fr/blogs/anse');
  assert.equal(await goes('/fr-fr/to-french'), '301 /fr-fr/blogs/anse');
  assert.equal(await goes('/fr-fr/blogs/anse'), 200);
  assert.equal(await goes('/fr-fr/to-query'), '301 /fr-fr/blogs/anse?a=1');
  assert.equal(await goes('/fr-fr/to-english'), '301 /en-us/blogs/anse');
  assert.equal(await goes('/fr-fr/to-plain'), '301 /fr-fr/blogs/anse');
  assert.equal(await goes('/fr-fr/to-other'), '301 https://example.org/blogs/anse');
});
