/**
 * apps/api · tests/listing-fields.e2e.test.mjs
 * A search listing over HTTP and in a real database, for everything that has one:
 * a field left out stays, a field sent empty is emptied, and nothing else that
 * makes or restores a record counted on the old way.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;
const body = '<p>Words.</p>';
const FULL = {
  title: 'Stored title', description: 'Stored words', canonicalUrl: 'https://a.example/x',
  ogImageUrl: 'https://a.example/x.png', noIndex: true, noFollow: true,
};

let api;
let admin;
const at = {};
const ok = async (method, path, sent) => {
  let answer = await admin(method, path, sent);
  // One person asking this fast meets the API's own limit. Refused is not done, so it is safe to repeat.
  while (answer.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1100));
    answer = await admin(method, path, sent);
  }
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.status} ${answer.text?.slice(0, 400)}`);
  return answer.data;
};
const stored = async (path) => {
  const { preview: _preview, ...fields } = await ok('GET', `${path}/seo`);
  return fields;
};

before(async () => {
  if (skip) return;
  api = await startOwnApi('_listing', { MAIL_TRANSPORT: 'memory' });
  admin = (await merchantOf(askerOf(api), { storeId: 'seed-store-us' })).admin;
  const blog = await ok('POST', '/content/blogs', { title: 'Quokka', handle: `quokka-${run}` });
  const post = await ok('POST', '/content/blog_posts', { blogId: blog.id, title: 'Quokka post', body });
  const page = await ok('POST', '/content/pages', { title: 'Quokka page', body });
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: `quokka_${run}`, name: 'Quokka', displayNameKey: 'name', settings: { hasPages: true, address: `quokka-${run}` },
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text', required: true }],
  });
  const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'One' }, status: 'draft' });
  const product = await ok('POST', '/catalog/products', { title: `Quokka ${run}`, price: { amount: '1.00', currency: 'USD' } });
  const collection = await ok('POST', '/catalog/collections', { title: `Quokkas ${run}` });
  Object.assign(at, {
    post: `/content/blog_posts/${post.id}`, page: `/content/pages/${page.id}`, blog: `/content/blogs/${blog.id}`,
    entry: `/content/metaobjects/${entry.id}`, 'content type': `/content/metaobject-definitions/${type.id}`,
    product: `/catalog/products/${product.id}`, collection: `/catalog/collections/${collection.id}`,
  });
});
after(() => api?.stop());

for (const kind of ['post', 'page', 'blog', 'entry', 'content type', 'product', 'collection']) {
  test(`${kind}: a field left out stays, and one sent empty is emptied`, { skip }, async () => {
    const path = at[kind];
    await ok('PATCH', `${path}/seo`, FULL);
    assert.deepEqual(await stored(path), FULL);

    for (const [name, value] of Object.entries({ title: 'New title', canonicalUrl: 'https://a.example/y', noIndex: false })) {
      const before = await stored(path);
      await ok('PATCH', `${path}/seo`, { [name]: value });
      assert.deepEqual(await stored(path), { ...before, [name]: value }, name);
    }
    await ok('PATCH', `${path}/seo`, { description: '', canonicalUrl: null });
    assert.deepEqual(await stored(path), { ...FULL, title: 'New title', description: null, canonicalUrl: null, noIndex: false });
  });
}

test('a copy has the listing of its original, and a restored version leaves the listing alone', { skip }, async () => {
  for (const kind of ['post', 'page', 'entry']) {
    const path = at[kind];
    await ok('PATCH', `${path}/seo`, FULL);
    const original = await stored(path);
    const copy = await ok('POST', `${path}/duplicate`, kind === 'entry' ? { name: 'Copy' } : {});
    const { canonicalUrl: _copied, ...copied } = await stored(path.replace(/[^/]+$/, copy.id));
    const { canonicalUrl: _was, ...was } = original;
    assert.deepEqual(copied, was, `${kind}: copy`);

    const { version } = await ok('GET', `${path}/detail`).then((data) => data.entry ?? data);
    await ok('PATCH', path, { version, ...(kind === 'entry' ? { values: { name: 'Two' } } : { title: 'Two' }) });
    const versions = await ok('GET', `${path}/revisions`);
    assert.ok(versions.length > 1, `${kind}: versions`);
    await ok('POST', `${path}/revisions/${versions.at(-1).id}/restore`, {});
    assert.deepEqual(await stored(path), original, `${kind}: restore`);
  }
});
