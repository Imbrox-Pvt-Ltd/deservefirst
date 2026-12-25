/**
 * apps/api · tests/blog-rename.e2e.test.mjs
 * A blog gets another address, and every link to it and to its posts still works.
 *
 * What the admin sends when both boxes are ticked: the blog, its feed, its tag
 * pages and its posts, in every language, however many posts there are and
 * however often the address changes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { inviteWith } from './colleagues.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { dropWorktreeDatabase } from './stack.mjs';

const SUFFIX = '_blogmove';
const HERE = 'seed-store-us';
const shop = 'acme-us.localhost';
const both = { createRedirect: true, createPostRedirects: true };
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let owner;
let pool;

const ok = async (call, method, path, body) => {
  const answer = await call(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const goes = async (path, host = shop) => {
  const { status, headers } = await ask(host, path);
  return headers.location ? `${status} ${headers.location}` : status;
};
const blogOf = (handle) => ok(owner.admin, 'POST', '/content/blogs', { title: handle, handle });
const postIn = (blog, handle, more = {}) =>
  ok(owner.admin, 'POST', '/content/blog_posts', { title: handle, handle, blogId: blog.id, body: '<p>Text</p>', status: 'published', ...more });
const rename = async (blog, handle, choice = both, call = owner.admin) => {
  const { version } = await ok(owner.admin, 'GET', `/content/blogs/${blog.id}`);
  return ok(call, 'PATCH', `/content/blogs/${blog.id}`, { version, handle, ...choice });
};
const inFrench = (kind, id, handle) =>
  ok(owner.admin, 'PATCH', `/content/${kind}/${id}/translations`, { locale: 'fr-FR', values: { handle } });
const rulesTo = async (address) =>
  (await pool.query('SELECT store_id, path FROM url_redirects WHERE deleted_at IS NULL AND (target = ? OR target LIKE ?)', [address, `${address}/%`]))[0];

before(async () => {
  if (skip) return;
  api = await startOwnApi(SUFFIX, { MAIL_TRANSPORT: 'memory' });
  pool = await createMysqlPool(api.database);
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: HERE });
  await ok(owner.admin, 'PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'] });
});
after(async () => {
  await pool?.end();
  await api?.stop();
  if (!skip) await dropWorktreeDatabase(SUFFIX);
});

test('a blog read by itself says where readers see it, under the handle it has now', { skip }, async () => {
  const blog = await blogOf('seen');
  const seen = async () => (await ok(owner.admin, 'GET', `/content/blogs/${blog.id}`)).previewUrl;
  assert.match(await seen(), /^https?:\/\/[^/]+\/blogs\/seen$/);
  await rename(blog, 'seen-again');
  assert.match(await seen(), /\/blogs\/seen-again$/);
});

test('the blog, its feed, its tag pages and its posts are found at their old addresses', { skip }, async () => {
  const blog = await blogOf('first');
  await postIn(blog, 'hello', { tags: ['care'] });
  await rename(blog, 'second');
  assert.equal(await goes('/blogs/first'), '301 /blogs/second');
  assert.equal(await goes('/blogs/first.atom'), '301 /blogs/second.atom');
  assert.equal(await goes('/blogs/first/tagged/care'), '301 /blogs/second/tagged/care');
  assert.equal(await goes('/blogs/first/hello'), '301 /blogs/second/hello');
  assert.equal(await goes('/fr-fr/blogs/first/hello'), '301 /fr-fr/blogs/second/hello');
  assert.equal(await goes('/fr-fr/blogs/first.atom'), '301 /fr-fr/blogs/second.atom');
  // The other store had no such blog, and hears nothing of this one.
  assert.equal(await goes('/blogs/first', 'acme-in.localhost'), 404);
});

test('the API leaves nothing behind unless it is asked to', { skip }, async () => {
  const blog = await blogOf('quiet');
  await postIn(blog, 'quiet-post');
  await rename(blog, 'silent', {});
  assert.equal(await goes('/blogs/quiet'), 404);
  assert.equal(await goes('/blogs/quiet/quiet-post'), 404);
});

test('there and back again, and on: no circle, and one step from every old address', { skip }, async () => {
  const blog = await blogOf('one');
  await postIn(blog, 'round');
  for (const handle of ['two', 'one', 'two', 'three', 'one']) await rename(blog, handle);
  for (const under of ['', '/round']) {
    assert.equal(await goes(`/blogs/one${under}`), 200);
    assert.equal(await goes(`/blogs/two${under}`), `301 /blogs/one${under}`);
    assert.equal(await goes(`/blogs/three${under}`), `301 /blogs/one${under}`);
  }
});

test('an address in another language goes there and back as well', { skip }, async () => {
  const blog = await blogOf('news');
  const post = await postIn(blog, 'story');
  await inFrench('blog_posts', post.id, 'histoire');
  await inFrench('blogs', blog.id, 'actualites');
  for (const [to, was] of [['nouvelles', 'actualites'], ['actualites', 'nouvelles'], ['nouvelles', 'actualites']]) {
    await inFrench('blogs', blog.id, to);
    for (const under of ['', '/histoire']) {
      assert.equal(await goes(`/fr-fr/blogs/${to}${under}`), 200);
      assert.equal(await goes(`/fr-fr/blogs/${was}${under}`), `301 /fr-fr/blogs/${to}${under}`);
    }
  }
  assert.equal(await goes('/fr-fr/blogs/actualites.atom'), '301 /fr-fr/blogs/nouvelles.atom');
  // The plain address moves; the French one is its own and stays.
  await rename(blog, 'journal');
  assert.equal(await goes('/blogs/news/story'), '301 /blogs/journal/story');
  assert.equal(await goes('/fr-fr/blogs/nouvelles/histoire'), 200);
  // An old plain address read in French is one step from the French one.
  assert.equal(await goes('/fr-fr/blogs/news'), '301 /fr-fr/blogs/nouvelles');
  assert.equal(await goes('/fr-fr/blogs/news/story'), '301 /fr-fr/blogs/nouvelles/histoire');
  assert.equal(await goes('/fr-fr/blogs/news/story?from=mail'), '301 /fr-fr/blogs/nouvelles/histoire?from=mail');
});

test('seven hundred posts move in one step, drafts included', { skip }, async (t) => {
  const blog = await blogOf('large');
  const count = 700;
  const rows = Array.from({ length: count }, (_, at) => {
    const n = String(at).padStart(4, '0');
    return [`${blog.id.slice(0, 20)}-${n}`, HERE, `large-${n}`, blog.id, `Post ${n}`, at % 2 ? 'published' : 'draft', at % 2 ? '2026-01-01' : null];
  });
  await pool.query('INSERT INTO blog_posts (id, store_id, handle, blog_id, title, status, published_at) VALUES ?', [rows]);
  for (const [to, was] of [['larger', 'large'], ['large', 'larger']]) {
    const from = performance.now();
    await rename(blog, to);
    t.diagnostic(`${count} posts: ${Math.round(performance.now() - from)} ms`);
    const rules = await rulesTo(`/blogs/${to}`);
    assert.equal(rules.length, count + 1);
    assert.ok(rules.every((rule) => rule.store_id === HERE && String(rule.path).startsWith(`/blogs/${was}`)));
    for (const n of ['0001', '0499', '0501', '0699']) {
      assert.equal(await goes(`/blogs/${was}/large-${n}`), `301 /blogs/${to}/large-${n}`);
    }
  }
});

test('somebody without the right for redirects may change the address, and the old links work', { skip }, async () => {
  const call = (method, path, body, who = owner.admin) => ok(who, method, path, body);
  const role = await call('POST', '/auth/organization/roles', {
    name: 'Blog desk', permissions: ['store.read', 'content.read', 'content.manage', 'content.publish'],
  });
  const invited = await inviteWith(owner.admin, role.id, { ask: call, storeId: HERE, run: Date.now().toString(36), as: 'desk' });
  const writer = (await merchantOf(ask, { ...invited, storeId: HERE })).admin;
  const rule = { from: '/pages/mine', to: '/pages/about' };
  assert.equal((await writer('POST', '/storefront/url-redirects', rule)).status, 403);

  const blog = await blogOf('desk');
  await postIn(blog, 'desk-post');
  await rename(blog, 'counter', both, writer);
  assert.equal(await goes('/blogs/desk'), '301 /blogs/counter');
  assert.equal(await goes('/blogs/desk/desk-post'), '301 /blogs/counter/desk-post');
});
