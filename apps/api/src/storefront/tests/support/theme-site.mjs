/**
 * Storefront · tests/support/theme-site.mjs
 * A small site on one of our own themes, answered by the real handler.
 *
 * The posts are dated and the posts either side of one come from the real
 * query code, so a theme that reads the order backwards fails here.
 * Layer: tests.
 */

import { join } from 'node:path';

import { StorefrontHandler } from '../../../../dist/storefront/api/index.js';
import { FilesystemThemeSource, SqlStorefrontData } from '../../../../dist/storefront/infrastructure/index.js';
import { mysqlDialect } from '../../../../dist/core/list-engine/dialect.js';
import { storefrontContext, withRequestContext } from '../../../../dist/core/tenant-context/index.js';
import { guardedRecorder } from './guarded-recorder.mjs';

export const THEMES = join(import.meta.dirname, '../../../../../../tools/platform-cli');
export const themeSource = (name) => new FilesystemThemeSource(join(THEMES, name));

export const blog = { id: 'b', handle: 'news', title: 'Field notes', commentPolicy: 'moderated' };

/** Newest first, as a blog is read. */
export const POSTS = [16, 15, 14].map((day) => ({
  id: `p${day}`,
  blogId: 'b',
  handle: `december-${day}`,
  title: `December ${day}`,
  author: 'Ada Moreau',
  excerpt: `What happened on the ${day}th.`,
  body: `<p>A day in the workshop.</p>`,
  tags: ['Workshop'],
  imageId: day === 15 ? 'i' : null,
  publishedAt: `2026-12-${day}T09:00:00.000Z`,
}));

const rowOf = (post) => ({
  id: post.id, blog_id: 'b', handle: post.handle, title: post.title, published_at: post.publishedAt, status: 'published',
});

export function siteOn(theme, { posts = POSTS, blogs = [blog], shop = {}, data = {}, options = {} } = {}) {
  const { executor } = guardedRecorder(() => posts.map(rowOf));
  const sql = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const store = {
    storeId: 'store_1',
    theme: typeof theme === 'string' ? themeSource(theme) : theme,
    themeVersion: 'v_1',
    data: {
      shop: async () => ({
        id: 's', name: 'Marrow & Co', description: 'Notes from a small workshop.', handle: 's',
        domain: 'shop.test', currency: 'USD', enabledLocales: ['en', 'fr'], defaultLocale: 'en', ...shop,
      }),
      settings: async () => ({}),
      productCount: async () => 0,
      collectionCount: async () => 0,
      allCollections: async () => [],
      productByHandle: async () => null,
      collectionByHandle: async () => null,
      pageByHandle: async (handle) =>
        ['about', 'contact'].includes(handle)
          ? { id: handle, handle, title: 'About', body: '<p>Two people.</p>', templateSuffix: handle === 'contact' ? 'contact' : null }
          : null,
      blogByHandle: async (handle) => blogs.find((entry) => entry.handle === handle) ?? null,
      articleByHandle: async (_blog, handle) => posts.find((post) => post.handle === handle) ?? null,
      articlesOfBlog: () => posts,
      newestArticles: async () => posts,
      allBlogs: async () => blogs,
      articleCountOfBlog: () => posts.length,
      blogOfArticle: () => blog,
      adjacentArticles: (blogId, id) =>
        withRequestContext(storefrontContext('store_1'), () => sql.adjacentArticles(blogId, id)),
      tagsOfBlog: () => ['Workshop'],
      policies: async () => ({}),
      image: (id) => (id === 'i' ? { id, src: 'https://cdn.test/a.jpg', alt: 'A bench', width: 1600, height: 1000 } : null),
      redirects: async () => [],
      search: async () => ({ products: [], collections: [], pages: [], articles: posts, queries: [] }),
      ...data,
    },
    comments: { published: async () => [], policyOf: async () => 'open', publishedCounts: async () => new Map() },
  };
  const handler = new StorefrontHandler({ resolve: async () => store }, options);
  const ask = async (input) => {
    const response = await handler.handle({ host: 'shop.test', query: '', method: 'GET', ...input });
    return { ...response, html: String(response.body) };
  };
  return {
    store,
    get: (path, query = '') => ask({ path, query }),
    post: (path, form) => ask({ path, method: 'POST', origin: 'https://shop.test', form }),
  };
}
