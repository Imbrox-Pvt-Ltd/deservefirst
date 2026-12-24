/**
 * apps/api · tests/renamed-records.e2e.test.mjs
 * A design that names a blog, a post, a page or a menu keeps finding it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const require = createRequire(import.meta.url);

const HOST = 'acme-in.localhost';
const STORE = 'seed-store-in';

/** Written before the renames, and never touched after. */
const NAMES = `<!doctype html><html><head>{{ content_for_header }}</head><body>{{ content_for_layout }}
<i id="blog">{{ blogs['okapi'].title }}|{{ blogs['okapi'].articles.first.title }}</i>
<i id="post">{{ articles['okapi/first-okapi'].title }}</i>
<i id="page">{{ pages['okapi-page'].title }}</i>
<i id="menu">{{ linklists['okapi-menu'].title }}</i>
<i id="newest">{{ shop.newest_articles.first.title }}</i>
<i id="blogs">{% for b in shop.blogs %}{{ b.handle }} {% endfor %}</i></body></html>`;

test('what a theme names is found after it was renamed', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('renamed');
  t.after(() => api.stop());
  const ask = askerOf(api);
  const { admin, wear } = await merchantOf(ask, { storeId: STORE });
  const ok = async (...call) => {
    const answer = await admin(...call);
    assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 400)}`);
    return answer.data;
  };
  const shown = async () => {
    const { body } = await ask(HOST, `/?fresh=${Math.random()}`);
    return Object.fromEntries([...body.matchAll(/<i id="(\w+)">([^<]*)<\/i>/g)].map(([, id, text]) => [id, text.trim()]));
  };
  // The database outlives a run, and an address in use would get another name.
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const pool = await createMysqlPool(api.database);
  t.after(() => pool.end());
  for (const table of ['blog_posts', 'blogs', 'pages', 'menus']) {
    await pool.query(`DELETE FROM ${table} WHERE store_id = ? AND title LIKE '%okapi%'`, [STORE]);
  }
  await pool.query("DELETE FROM earlier_handles WHERE store_id = ? AND was LIKE '%okapi%'", [STORE]);

  await ok('PUT', '/storefront/access', { state: 'open' });
  await wear({ 'layout/theme.liquid': NAMES });
  const live = { status: 'published', body: '<p>Words.</p>' };
  const blog = await ok('POST', '/content/blogs', { title: 'Okapi notes', handle: 'okapi' });
  const other = await ok('POST', '/content/blogs', { title: 'Okapi archive', handle: 'okapi-archive' });
  const post = await ok('POST', '/content/blog_posts', { blogId: blog.id, title: 'First okapi', handle: 'first-okapi', ...live });
  const page = await ok('POST', '/content/pages', { title: 'Okapi page', handle: 'okapi-page', body: '<p>Words.</p>' });
  await ok('POST', `/content/pages/${page.id}/status`, { version: page.version, status: 'published' });
  const menu = await ok('POST', '/content/menus', { title: 'Okapi menu', handle: 'okapi-menu', items: [] });

  const named = { blog: 'Okapi notes|First okapi', post: 'First okapi', page: 'Okapi page', menu: 'Okapi menu', newest: 'First okapi' };
  const held = async (when) => {
    const { blogs, ...rest } = await shown();
    assert.deepEqual(rest, named, when);
    return blogs.split(' ');
  };
  await held('before');

  const rename = async (path, handle, more = {}) => {
    const { version } = await ok('GET', path);
    return ok('PATCH', path, { version, handle, ...more });
  };
  await rename(`/content/blogs/${blog.id}`, 'okapi-journal');
  await rename(`/content/blog_posts/${post.id}`, 'opening-okapi');
  await rename(`/content/pages/${page.id}`, 'okapi-story');
  await rename(`/content/menus/${menu.id}`, 'okapi-links');
  const blogs = await held('after one rename');
  assert.ok(blogs.includes('okapi-journal') && !blogs.includes('okapi'));

  await rename(`/content/blogs/${blog.id}`, 'okapi-diary');
  await rename(`/content/menus/${menu.id}`, 'okapi-footer');
  await held('after a second rename');

  // An old address is still the merchant's choice, not something that comes with it.
  assert.equal((await ask(HOST, '/pages/okapi-story')).status, 200);

  // The editor shows the same records for the same names.
  for (const [type, handle, title, now] of [
    ['blog', 'okapi', 'Okapi notes', 'okapi-diary'],
    ['article', 'okapi/first-okapi', 'First okapi', 'okapi-diary/opening-okapi'],
    ['link_list', 'okapi-menu', 'Okapi menu', 'okapi-footer'],
  ]) {
    const { matches } = await ok('GET', `/storefront/editor/resources?type=${type}&handles=${encodeURIComponent(handle)}`);
    assert.deepEqual(matches.map((match) => [match.handle, match.title, match.now]), [[handle, title, now]], type);
  }

  // A draft that takes the old name is what that name means now, and stays unseen.
  const draft = await ok('POST', '/content/pages', { title: 'Okapi secret', handle: 'okapi-page', body: '<p>Words.</p>' });
  assert.equal((await shown()).page, '');
  await ok('DELETE', `/content/pages/${draft.id}`);
  assert.equal((await shown()).page, 'Okapi page');

  // A post that moved to another blog, and the blog it came from is gone.
  const { version } = await ok('GET', `/content/blog_posts/${post.id}`);
  await ok('PATCH', `/content/blog_posts/${post.id}`, { version, blogId: other.id });
  assert.equal((await shown()).post, 'First okapi');
  await ok('DELETE', `/content/blogs/${blog.id}`);
  const after = await shown();
  assert.equal(after.post, 'First okapi');
  assert.equal(after.blog, '|');
});
