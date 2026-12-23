/**
 * apps/api · tests/public-email.e2e.test.mjs
 * Every kind of public address, read as a stranger, for a staff member's email.
 *
 * The owner's sign-in address was once the byline of every post they wrote: on
 * the page, in the blog's list, in the feed and in the structured data search
 * engines keep. So this signs up nobody in particular; it puts an address
 * everywhere one was ever stored, and then reads the whole site for any part
 * of it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';

const V = '2026-01';
const STORE = 'seed-store-us';
/** Rare enough that finding either half anywhere is the leak and not a word. */
const LOCAL = `zq-owner-${Date.now().toString(36)}`;
const EMAIL = `${LOCAL}@staff-secret.test`;

let api;
let pool;
let cookie;
let storeName;

const call = async (method, path, body) => {
  const response = await fetch(`${api.url}/${V}${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${JSON.stringify(answer.errors)}`);
  return { data: answer.data, cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0] };
};

/** As a reader's browser asks: the store is the host, which `fetch` will not set. */
const read = (path, { accept, form } = {}) =>
  new Promise((resolve, reject) => {
    const host = `acme-us.localhost:${api.port}`;
    const body = form ? new URLSearchParams(form).toString() : null;
    const asked = httpRequest(
      {
        host: '127.0.0.1', port: api.port, path, method: form ? 'POST' : 'GET',
        headers: {
          host,
          ...(accept ? { 'accept-encoding': accept } : {}),
          ...(form ? { origin: `http://${host}`, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) } : {}),
        },
      },
      (response) => {
        const parts = [];
        response.on('data', (chunk) => parts.push(chunk));
        response.on('end', () => {
          const how = response.headers['content-encoding'];
          const bytes = Buffer.concat(parts);
          const text = how === 'br' ? brotliDecompressSync(bytes) : how === 'gzip' ? gunzipSync(bytes) : bytes;
          resolve({
            status: response.statusCode, how, kept: response.headers['x-cache'] === 'hit',
            text: `${JSON.stringify(response.headers)}\n${text}`,
          });
        });
      },
    ).on('error', reject);
    asked.end(body ?? undefined);
  });

const post = async (title, over = {}) => {
  const { data } = await call('POST', '/content/blog_posts', {
    title, body: `<p>${title} body</p>`, status: 'published', tags: ['leak-check'], ...over,
  });
  return data;
};

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('public email crawl', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_email');
  pool = await createMysqlPool(api.database);
  ({ cookie } = await call('POST', '/auth/login', {
    email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase',
  }));
  await call('POST', '/auth/switch-store', { storeId: STORE });
  const { data: session } = await call('GET', '/auth/session');
  storeName = session.stores.find((store) => store.id === STORE).name;
  await pool.query('UPDATE users SET email = ?, first_name = NULL, last_name = NULL WHERE id = ?', [
    EMAIL, session.userId,
  ]);
});

after(async () => {
  // The seed signs in by this address, and the schema outlives the run.
  await pool?.query("UPDATE users SET email = 'dev@acme.test', first_name = 'Dev', last_name = 'User' WHERE email = ?", [EMAIL]);
  await api?.stop();
  await pool?.end();
});

describe('no public page carries a staff email', { concurrency: 1 }, () => {
  test('every route type, with an address stored everywhere one ever was', async (t) => {
    if (!api) return t.skip();
    const { data: blog } = await call('POST', '/content/blogs', {
      title: `Leak ${LOCAL.slice(-4)}`, commentPolicy: 'open',
    });
    const { data: shown } = await call('POST', '/content/pages', { title: 'Leak page', body: '<p>Page</p>' });
    const { data: edited } = await call('PATCH', `/content/pages/${shown.id}`, { body: '<p>Page, edited</p>', version: shown.version });
    await call('POST', `/content/pages/${shown.id}/status`, { status: 'published', version: edited.version });
    const mine = await post(`Written by nobody named ${LOCAL.slice(-4)}`, { blogId: blog.id });
    const old = await post(`Stored long ago ${LOCAL.slice(-4)}`, { blogId: blog.id });
    // What the old code stored, and what an import can: the drop is the last guard.
    await pool.query('UPDATE blog_posts SET author = ? WHERE id = ?', [EMAIL, old.id]);
    await pool.query('UPDATE blog_post_revisions SET author_name = ? WHERE post_id IN (?, ?)', [EMAIL, mine.id, old.id]);
    await pool.query('UPDATE page_revisions SET author_name = ? WHERE store_id = ?', [EMAIL, STORE]);
    await pool.query(
      `INSERT INTO blog_comments (id, store_id, handle, blog_id, post_id, author_name, author_email, body, status, ip_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'A comment by the owner', 'approved', 'x')`,
      [`c-${LOCAL}`, STORE, `c-${LOCAL}`, blog.id, old.id, EMAIL, EMAIL],
    );
    const article = `/blogs/${blog.handle}/${old.handle}`;
    // The same site in its other language, with a menu translated into it.
    await call('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-CA'] });
    const { data: menus } = await call('GET', '/content/menus?limit=9');
    const menu = menus[0] ?? (await call('POST', '/content/menus', { title: 'Main menu', handle: 'main-menu', items: [] })).data;
    await call('PATCH', `/content/menus/${menu.id}/translations`, { locale: 'fr-CA', values: { title: 'Menu traduit' } });
    const french = new URL(/hreflang="fr[^"]*" href="([^"]*)"/.exec((await read('/')).text)[1]).pathname.replace(/\/$/, '');
    const paths = [
      '/', `/blogs/${blog.handle}`, `/blogs/${blog.handle}/tagged/leak-check`,
      `/blogs/${blog.handle}/${mine.handle}`, article, `/blogs/${blog.handle}.atom`,
      `/pages/${shown.handle}`, '/policies/privacy-policy',
      '/search', '/search?q=Written', '/search?q=Stored&type=article',
      `/search?q=${encodeURIComponent(EMAIL)}`, '/search/suggest?q=Stored',
      // Found by their text and by their tag, not by their title.
      '/search?q=body', '/search?q=edited', '/search?q=leak-check',
      '/search/suggest?q=body', '/search/suggest.json?q=leak-check&resources[type]=article',
      '/search/suggest.json?q=Stored&resources[type]=article,page',
      '/collections', '/collections/all', '/collections/all.atom', '/products/linen-shirt', '/cart',
      '/sitemap.xml', '/sitemap_article_1.xml', '/sitemap_blog_1.xml', '/sitemap_page_1.xml',
      '/sitemap_product_1.xml', '/sitemap_collection_1.xml', '/robots.txt', '/password', '/account/login',
      '/no-such-page', '/blogs/no-such-blog',
      `${french}/`, `${french}/blogs/${blog.handle}`, `${french}${article}`, `${french}/search?q=Stored`,
    ];
    // And whatever the site itself links to, so a new route type is read too.
    const linked = new Set(paths);
    for (const path of ['/', '/sitemap.xml', '/sitemap_article_1.xml', '/sitemap_page_1.xml']) {
      const { text } = await read(path);
      for (const [, found] of text.matchAll(/(?:href="|<loc>https?:\/\/[^/<]+)(\/[^"<#]*)/g)) linked.add(found);
    }

    const asked = [...linked].filter((path) => !/^\/(assets|files|cdn)\//.test(path)).slice(0, 120);
    const answered = {};
    let squeezed = 0;
    let kept = 0;
    // Each as it is made, as it is kept, and in both compressed forms.
    for (const path of asked) for (const accept of [undefined, undefined, 'gzip', 'br']) {
      let answer = await read(path, { accept });
      // Searching has a budget of its own. A refusal has nothing in it to find.
      while (answer.status === 429) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        answer = await read(path, { accept });
      }
      const { status, text, how, kept: hit } = answer;
      answered[path] = status;
      if (how) squeezed += 1;
      if (hit) kept += 1;
      assert.ok(status < 500, `${path} answered ${status}`);
      const seen = text
        // A search page repeats what was searched for. That is the reader's own word.
        .replaceAll(path.includes('?q=zq-') ? /zq-owner[^"'<&\s]*/g : /$^/g, '');
      assert.ok(!seen.includes(LOCAL), `${path} shows the owner's address`);
      assert.ok(!seen.includes('staff-secret'), `${path} shows the owner's domain`);
    }
    assert.ok(squeezed > 20 && kept > 20, `${squeezed} compressed and ${kept} kept answers read`);
    // The pages that would carry a byline were really there, and carry the store.
    for (const path of [article, `/blogs/${blog.handle}`, `/blogs/${blog.handle}.atom`, `/pages/${shown.handle}`, '/sitemap.xml']) {
      assert.equal(answered[path], 200, path);
    }
    assert.ok((await read(article)).text.includes(storeName));
    assert.match((await read('/search?q=leak-check')).text, /Stored long ago/, 'the search pages above list posts');
    assert.match((await read(`/blogs/${blog.handle}.atom`)).text, new RegExp(`<name>${storeName}</name>`));
  });

  test('an address typed as an author, or as a commenter’s name, is refused', async (t) => {
    if (!api) return t.skip();
    const response = await fetch(`${api.url}/${V}/content/blog_posts`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Typed author', authorName: EMAIL }),
    });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).errors[0].reason, 'blogPost.author.email');
  });

  test('a visitor cannot sign a comment with an address, in any form that is shown', async (t) => {
    if (!api) return t.skip();
    const { data: blog } = await call('POST', '/content/blogs', { title: `Signed ${LOCAL.slice(-4)}`, commentPolicy: 'open' });
    const article = await post(`Signed ${LOCAL.slice(-4)}`, { blogId: blog.id });
    const path = `/blogs/${blog.handle}/${article.handle}`;
    const say = (name, body) => read(`${path}/comments`, {
      form: { form_type: 'new_comment', 'comment[author]': name, 'comment[email]': 'reader@example.test', 'comment[body]': body },
    });
    for (const name of ['reader@example.test', ` ${EMAIL} `, `Ann <${EMAIL}>`, `Ann ${EMAIL} Smith`]) await say(name, `As ${name}`);
    const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM blog_comments WHERE post_id = ?', [article.id]);
    assert.equal(Number(row.n), 0, 'nothing was kept under an address');
    await say('Ann Smith', 'As herself');
    const [[own]] = await pool.query('SELECT COUNT(*) AS n FROM blog_comments WHERE post_id = ?', [article.id]);
    assert.equal(Number(own.n), 1, 'an ordinary name is taken');
    assert.ok(!(await read(path)).text.includes('reader@example.test'));
  });

  test('the migration clears every address already stored as an author', async (t) => {
    if (!api) return t.skip();
    const file = await readFile(join(ROOT, 'migrations/0013_fix_staff_author_names.sql'), 'utf8');
    const statements = file.replace(/^--.*$/gm, '').split(/;\s*$/m).filter((sql) => sql.trim() !== '');
    for (const sql of statements) await pool.query(sql);
    for (const [table, column] of [
      ['blog_posts', 'author'], ['blog_post_revisions', 'author_name'], ['page_revisions', 'author_name'],
    ]) {
      const [[row]] = await pool.query(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} LIKE '%@%'`);
      assert.equal(Number(row.n), 0, `${table}.${column}`);
    }
  });

  test('naming oneself puts the name on what was already published', async (t) => {
    if (!api) return t.skip();
    const post = (await call('GET', '/content/blog_posts?query=Written&limit=1')).data[0];
    await call('PATCH', '/auth/me', { firstName: 'Ines', lastName: 'Moreau' });
    const blog = (await call('GET', '/content/blogs?limit=250')).data.find((entry) => entry.id === post.blogId);
    assert.match((await read(`/blogs/${blog.handle}/${post.handle}`)).text, /Ines Moreau/);
  });
});
