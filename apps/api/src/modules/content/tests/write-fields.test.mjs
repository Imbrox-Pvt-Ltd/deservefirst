/**
 * Content · tests/write-fields.test.mjs
 * A write saves what it was sent or says which field it will not.
 *
 * Driven through the routes themselves: the loss was between the request and
 * the service, where neither of their own tests could see it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contentController } from '../../../../dist/modules/content/api/content.controller.js';
import { PageService } from '../../../../dist/modules/content/application/index.js';

/** Notes the write that got through, and answers something every DTO can read. */
function recorder() {
  const calls = [];
  const record = { id: 'x', tags: [], seo: {}, items: [], version: 2 };
  const service = new Proxy({}, {
    get: (_, name) => async (...args) => (calls.push([name, ...args]), record),
  });
  return { calls, service };
}

function call(method, path, body, services) {
  const route = contentController(services).routes.find((r) => r.method === method && r.path === path);
  return route.handle({
    body, params: { id: 'x' }, query: new URLSearchParams(), storeId: 's1',
    context: { userId: 'u1', permissions: ['content.manage', 'content.publish'] },
  });
}

const everything = (service) =>
  ({ pages: service, blogs: service, blogPosts: service, menus: service, policies: service, metaobjects: service });

const REFUSED = [
  ['POST', '/pages', { title: 'A', status: 'published' }, 'status'],
  ['POST', '/pages', { title: 'A', scheduledAt: null }, 'scheduledAt'],
  ['PATCH', '/pages/:id', { version: 1, status: 'published' }, 'status'],
  ['PATCH', '/pages/:id', { version: 1, tittle: 'A' }, 'tittle'],
  ['POST', '/pages/:id/status', { version: 1, status: 'publised' }, 'status'],
  ['POST', '/blog_posts', { title: 'A', scheduledAt: '2030-01-01' }, 'scheduledAt'],
  ['POST', '/blog_posts', { title: 'A', createRedirect: true }, 'createRedirect'],
  ['PATCH', '/blog_posts/:id', { version: 1, commentPolicy: 'open' }, 'commentPolicy'],
  ['PATCH', '/blog_posts/:id', { version: 1, seo: { canonicalUrl: '/x' } }, 'seo.canonicalUrl'],
  ['PATCH', '/blog_posts/:id', { version: 1, seo: 'text' }, 'seo'],
  ['PATCH', '/blog_posts/:id', { version: 1, image: { fileId: 'f', width: 9 } }, 'image.width'],
  ['POST', '/blogs', { title: 'A', status: 'draft' }, 'status'],
  ['PATCH', '/blogs/:id', { version: 1, comments: 'open' }, 'comments'],
  ['POST', '/menus', { title: 'A', handle: 'a', items: 'none' }, 'items'],
  ['PATCH', '/menus/:id', { version: 1, items: {} }, 'items'],
];

for (const [method, path, body, field] of REFUSED) {
  test(`${method} ${path} refuses ${field}, and writes nothing`, async () => {
    const { calls, service } = recorder();
    await assert.rejects(call(method, path, body, everything(service)), (error) => {
      assert.deepEqual([error.name, error.status, error.field], ['ContentInvariantError', 422, field]);
      assert.match(error.reason, /^content\./);
      return true;
    });
    assert.deepEqual(calls, []);
  });
}

test('a menu patch keeps a handle it does not move out of the answer', async () => {
  const { calls, service } = recorder();
  await assert.rejects(call('PATCH', '/menus/:id', { version: 1, handle: 'b' }, everything(service)), { field: 'handle' });
  assert.deepEqual(calls, []);
});

test('everything each write does read still gets through', async () => {
  const post = { blogId: 'b', title: 'A', handle: 'a', body: '', excerpt: null, author: 'A', authorName: 'A', authorUserId: null, tags: [], image: { fileId: 'f', alt: '', url: '/f' }, status: 'draft', publishedAt: null, templateSuffix: null, seo: { title: null, description: null } };
  const blog = { title: 'A', handle: 'a', commentPolicy: 'open', templateSuffix: null, seo: {} };
  for (const [method, path, body, name] of [
    ['POST', '/blog_posts', post, 'create'],
    ['PATCH', '/blog_posts/:id', { ...post, version: 1, createRedirect: false }, 'save'],
    ['POST', '/blogs', blog, 'create'],
    ['PATCH', '/blogs/:id', { ...blog, version: 1, createRedirect: true, createPostRedirects: true }, 'update'],
    ['POST', '/menus', { title: 'A', handle: 'a', items: [] }, 'create'],
    ['PATCH', '/menus/:id', { version: 1, title: 'A', items: [] }, 'save'],
    ['PATCH', '/pages/:id', { version: 1, title: 'A', body: '', handle: 'a', templateSuffix: 'wide', createRedirect: true }, 'update'],
  ]) {
    const { calls, service } = recorder();
    await call(method, path, body, everything(service));
    assert.equal(calls[0][0], name, `${method} ${path}`);
  }
});

test('a new page keeps the template it was created with', async () => {
  const rows = [];
  const pages = new PageService(
    { takenHandles: async () => new Set(), insert: async (page) => (rows.push(page), page) },
    { slugify: (value) => value.toLowerCase(), disambiguate: (base) => base, newId: () => 'p1', recordTimeline: async () => {} },
  );
  const made = await call('POST', '/pages', { title: 'Contact', templateSuffix: 'contact' }, { pages });
  assert.equal(made.templateSuffix, 'contact');
  assert.equal(rows[0].templateSuffix, 'contact');
  await assert.rejects(call('POST', '/pages', { title: 'B', templateSuffix: '../b' }, { pages }), { field: 'templateSuffix' });
});
