/**
 * apps/api · tests/private-render.e2e.test.mjs
 * Nothing of a store that is shut comes out through the way pages are rendered.
 *
 * Pages are rendered on threads that read the store for themselves, and an old
 * page may stand in for one that cannot be rendered. Both are ways to show
 * something the store no longer shows. Everything it publishes here carries
 * one word, so an answer that has the word is a leak whatever it looks like.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { askerOf, before, HANG, merchantOf, onlyLive } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const require = createRequire(import.meta.url);
const HOST = 'acme-in.localhost';
const STORE = 'seed-store-in';

/** Everything a theme can ask for by name, put where a stranger would see it. */
const TELL_ALL = `{{ blogs['news'].title }}{% for a in blogs['news'].articles %}{{ a.title }}{{ a.content }}{% endfor %}
{{ articles['news/quagga-post'].title }}{{ pages['quagga-page'].title }}{{ pages['quagga-page'].content }}
{% for l in linklists['main-menu'].links %}{{ l.title }}{{ l.url }}{% endfor %}`;
const RUNAWAY = { 'layout/theme.liquid': before(onlyLive(HANG)) };

const PAGES = [
  '/', '/blogs/news', '/blogs/news/quagga-post', '/blogs/news/tagged/quagga', '/pages/quagga-page', '/search?q=quagga',
  '/fr', '/fr/blogs/news', '/fr/blogs/news/quagga-post', '/fr/pages/quagga-page', '/fr/search?q=quagga',
  '/?posted=sent', '/blogs/news/quagga-post?preview=nonsense', '/no/such/page',
  // For a script, and in another language answered like a page. The page says nothing.
  '/fr/search/suggest?q=quagga&section_id=main-search',
];
const MACHINES = [
  '/blogs/news.atom', '/fr/blogs/news.atom', '/sitemap.xml', '/sitemap_article_1.xml',
  '/search/suggest?q=quagga&section_id=main-search',
  '/recommendations/products?product_id=1&section_id=main-search',
];

test('a store that is shut stays shut, however its pages are made', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('sealed');
  t.after(() => api.stop());
  // Another process, for what this one is never told about.
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const elsewhere = await createMysqlPool(api.database);
  t.after(() => elsewhere.end());
  const sql = (text, values = []) => elsewhere.query(text, values);
  await sql('UPDATE stores SET locales = ? WHERE id = ?', [JSON.stringify(['en-US', 'fr']), STORE]);
  // The database outlives a run, and an address in use would get another name.
  for (const table of ['blog_posts', 'pages']) {
    await sql(`DELETE FROM ${table} WHERE store_id = ? AND handle LIKE 'quagga%'`, [STORE]);
  }

  const ask = askerOf(api);
  const mine = (path, more) => ask(HOST, path, more);
  const { admin, wear } = await merchantOf(ask, { storeId: STORE });
  const ok = async (...call) => {
    const answer = await admin(...call);
    assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 400)}`);
    return answer.data;
  };
  const access = (change) => ok('PUT', '/storefront/access', change);
  /** The address somebody typed comes back to them, and is not a leak. */
  const tells = ({ body, headers }) =>
    /quagga/i.test(body.replace(/name="return_to" value="[^"]*"/g, '')) || /quagga/i.test(headers.link ?? '');

  const listed = (data) => (Array.isArray(data) ? data : (data.nodes ?? data.items));
  const blogs = listed(await ok('GET', '/content/blogs'));
  const news = blogs.find((blog) => blog.handle === 'news') ?? (await ok('POST', '/content/blogs', { title: 'News', handle: 'news' }));
  const post = await ok('POST', '/content/blog_posts', {
    blogId: news.id, title: 'Quagga post', handle: 'quagga-post', body: '<p>quagga words</p>', tags: ['quagga'],
    status: 'published',
  });
  await ok('PATCH', `/content/blog_posts/${post.id}/translations`, { locale: 'fr', values: { title: 'Le quagga', body: '<p>mots quagga</p>' } });
  const page = await ok('POST', '/content/pages', { title: 'Quagga page', handle: 'quagga-page', body: '<p>quagga</p>' });
  await ok('POST', `/content/pages/${page.id}/status`, { version: page.version, status: 'published' });
  const menus = listed(await ok('GET', '/content/menus'));
  const item = { id: 'quagga', title: 'Quagga menu', target: 'http', url: 'https://quagga.example' };
  const main = menus.find((entry) => entry.handle === 'main-menu');
  if (main) {
    const menu = await ok('GET', `/content/menus/${main.id}`);
    const items = [...menu.items.filter(({ id }) => id !== item.id), item];
    await ok('PATCH', `/content/menus/${menu.id}`, { version: menu.version, items });
  } else await ok('POST', '/content/menus', { title: 'Main', handle: 'main-menu', items: [item] });

  await access({ state: 'open' });
  await wear({});
  /** Pages made while the store is open, so there is something to bring back. */
  const remember = async () => {
    await access({ state: 'open' });
    for (const path of ['/', '/blogs/news', '/blogs/news/quagga-post', '/fr/blogs/news/quagga-post']) {
      const page = await mine(path);
      assert.equal(page.status, 200, path);
      assert.ok(tells(page), `${path} shows what it publishes`);
    }
  };
  const shut = async (what) => {
    for (const [paths, status] of [[PAGES, 200], [MACHINES, 404]]) {
      for (const path of paths) {
        const page = await mine(path);
        assert.equal(page.status, status, `${what}: ${path}`);
        assert.ok(!tells(page), `${what}: ${path} leaks`);
        assert.match(page.body, /type="password"/, `${what}: ${path}`);
        assert.equal(page.headers['x-page'], undefined, path);
        assert.equal(page.headers['cache-control'], 'private, no-store', path);
        assert.match(page.headers['x-robots-tag'], /noindex/, path);
      }
    }
    const comment = await mine('/blogs/news/quagga-post/comments', { form: { author: 'A', email: 'a@example.test', body: 'x' } });
    assert.equal(comment.status, 403, `${what}: a comment`);
    assert.ok(!tells(comment), `${what}: a comment`);
  };

  await t.test('a password page drawn on a thread is told nothing the store publishes', async () => {
    await remember();
    await access({ state: 'private', password: 'spring-2027', message: 'We open in May.' });
    await wear({ 'sections/main-password.liquid': before(`${TELL_ALL}<i>{{ shop.password_set }}</i><script src="{{ 'theme.js' | asset_url }}"></script>`) });
    await shut('a theme that tells all');

    const page = await mine('/');
    assert.match(page.body, /We open in May\./);
    assert.match(page.body, /<i>true<\/i>/);
    assert.match((await mine('/fr')).body, /<html lang="fr"/);
    const policy = page.headers['content-security-policy'] ?? page.headers['content-security-policy-report-only'];
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    assert.ok(nonce, 'the page has a policy');
    assert.ok(new RegExp(`<script nonce="${nonce}" src="[^"]*theme\\.js`).test(page.body), 'a theme’s own script may run');
    assert.ok(!(await mine('/')).body.includes(nonce), 'once');
  });

  const cookieFor = async () => {
    const entered = await mine('/password', { form: { password: 'spring-2027', return_to: '/' } });
    assert.equal(entered.status, 303, entered.body.slice(0, 200));
    return String(entered.headers['set-cookie']).split(';')[0];
  };

  await t.test('what somebody with the password was shown is never shown again', async () => {
    const cookie = await cookieFor();
    const inside = await mine('/blogs/news/quagga-post', { cookie });
    assert.equal(inside.status, 200);
    assert.ok(tells(inside));
    assert.equal(inside.headers['cache-control'], 'private, no-store');

    await wear(RUNAWAY);
    const stopped = await mine('/blogs/news/quagga-post', { cookie });
    assert.equal(stopped.status, 503);
    assert.equal(stopped.headers['cache-control'], 'private, no-store');
    assert.ok(!tells(stopped));

    // Open now, with the same theme that cannot be shown: nothing to fall back on.
    await access({ state: 'open' });
    const open = await mine('/blogs/news/quagga-post');
    assert.equal(open.status, 503);
    assert.ok(!tells(open));
  });

  await t.test('a password page that hangs is replaced by the platform’s own', async () => {
    await wear({});
    await remember();
    await wear({ ...RUNAWAY, 'layout/password.liquid': before(onlyLive(HANG)) });
    // The fallback works, or the next lines would prove nothing.
    const kept = await mine('/blogs/news/quagga-post');
    assert.equal(kept.headers['x-page'], 'last good copy');
    assert.ok(tells(kept));

    await access({ state: 'private' });
    await shut('a theme that hangs');
    await access({ state: 'open' });
  });

  await t.test('closing the store while a page is being made', async () => {
    await wear({});
    await remember();
    await wear(RUNAWAY);
    const under = mine('/');
    await new Promise((done) => setTimeout(done, 400));
    await access({ state: 'private' });
    const answer = await under;
    assert.equal(answer.status, 503);
    assert.ok(!tells(answer));
    await access({ state: 'open' });
  });

  const later = () => new Promise((done) => setTimeout(done, 5_500));
  /** An open store whose theme hangs, showing old pages; then `change`; then nothing old. */
  const withdrawn = async (change, paths, back) => {
    await wear({});
    // A page made within five seconds of a change is not trusted to be newer.
    await later();
    await remember();
    await wear(RUNAWAY);
    assert.ok(tells(await mine(paths[0])), 'the old page stands in until then');
    await change();
    for (const path of paths) {
      const page = await mine(path);
      assert.ok(!tells(page), `${path} brings it back`);
      assert.equal(page.headers['x-page'], undefined, path);
    }
    await back();
  };
  const everywhere = ['/blogs/news/quagga-post', '/', '/blogs/news', '/fr/blogs/news/quagga-post'];
  const current = async () => (await ok('GET', `/content/blog_posts/${post.id}`));

  await t.test('a post unpublished here', () =>
    withdrawn(
      async () => ok('PATCH', `/content/blog_posts/${post.id}`, { version: (await current()).version, status: 'draft' }),
      everywhere,
      async () => ok('PATCH', `/content/blog_posts/${post.id}`, { version: (await current()).version, status: 'published' }),
    ));

  // From here on the database changes and this process is not told.
  await t.test('a post unpublished by another process', () =>
    withdrawn(
      () => sql("UPDATE blog_posts SET status = 'draft', updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [post.id]),
      everywhere,
      async () => sql("UPDATE blog_posts SET status = 'published', updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [post.id]),
    ));

  await t.test('a store closed by another process', () =>
    withdrawn(
      () => sql("UPDATE storefront_access SET state = 'private' WHERE store_id = ?", [STORE]),
      everywhere,
      () => sql("UPDATE storefront_access SET state = 'open' WHERE store_id = ?", [STORE]),
    ));

  await t.test('a store suspended by another process', () =>
    withdrawn(
      () => sql("UPDATE stores SET status = 'paused' WHERE id = ?", [STORE]),
      everywhere,
      // Remembered for five seconds by whoever resolves the address.
      async () => (await sql("UPDATE stores SET status = 'active' WHERE id = ?", [STORE]), later()),
    ));

  await t.test('the online store switched off', () =>
    withdrawn(
      () => ok('PUT', '/platform/store-modules/storefront', { enabled: false }),
      everywhere,
      () => ok('PUT', '/platform/store-modules/storefront', { enabled: true }),
    ));

  await t.test('a draft behind a signed link, shown by nobody else’s request', async () => {
    await wear({});
    const draft = await ok('POST', '/content/blog_posts', { blogId: news.id, title: 'Quagga draft', handle: 'quagga-draft', body: '<p>quagga draft</p>' });
    const link = new URL((await ok('POST', `/content/blog_posts/${draft.id}/preview-link`, {})).url);
    await access({ state: 'private' });
    const shown = await mine(`${link.pathname}${link.search}`);
    assert.equal(shown.status, 200);
    assert.match(shown.body, /quagga draft/i);
    assert.equal(shown.headers['cache-control'], 'private, no-store');
    assert.equal(shown.headers['referrer-policy'], 'no-referrer');
    assert.ok(!tells(await mine(link.pathname)));
    await access({ state: 'open' });
    const gone = await mine(link.pathname);
    assert.equal(gone.status, 404);
    assert.doesNotMatch(gone.body, /quagga draft/i);
  });
});
