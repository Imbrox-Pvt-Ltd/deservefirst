/**
 * Storefront · tests/blog-tagged.test.mjs
 * `/blogs/{blog}/tagged/{tag}`, and what a post tells a theme about itself.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { articleDrop, blogDrop, createDropContext, matchRoute } from '../../../dist/storefront/domain/index.js';

test('a tagged address is the blog, narrowed', () => {
  assert.deepEqual(matchRoute('/blogs/news/tagged/linen+care'), {
    pageType: 'blog', handle: 'news', tags: ['linen', 'care'],
  });
});

test('a post may still be called tagged', () => {
  const match = matchRoute('/blogs/news/tagged');
  assert.equal(match.pageType, 'article');
  assert.equal(match.handle, 'tagged');
});

test('a narrowed blog asks for only those posts', async () => {
  const asked = [];
  const context = createDropContext({ currency: 'USD', locale: 'en', baseUrl: 'https://x.test', load: { articlesOfBlog: async (...args) => (asked.push(args), []) },
  });
  await blogDrop({ id: 'b1', title: 'News', handle: 'news', currentTags: ['Linen'] }, context).articles;
  assert.deepEqual(asked, [['b1', ['Linen']]]);
});

test('a post prints its own image and loads its tags', async () => {
  const context = createDropContext({ currency: 'USD', locale: 'en', baseUrl: 'https://x.test', load: { tagsOfArticle: async () => ['Linen'] } });
  const drop = articleDrop(
    { id: 'p1', title: 'One', handle: 'one', blogHandle: 'news', image: { id: 'f1', src: '/f.png', alt: 'A' } },
    context,
  );
  assert.deepEqual(await drop.tags, ['Linen']);
  assert.equal((await drop.image).alt, 'A');
});
