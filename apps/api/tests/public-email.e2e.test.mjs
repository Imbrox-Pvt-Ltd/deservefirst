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
import { get as httpGet } from 'node:http';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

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
const read = (path) =>
  new Promise((resolve, reject) => {
    httpGet(
      { host: '127.0.0.1', port: api.port, path, headers: { host: `acme-us.localhost:${api.port}` } },
      (response) => {
        let body = '';
        response.on('data', (chunk) => { body += chunk; });
        response.on('end', () =>
          resolve({ status: response.statusCode, text: `${JSON.stringify(response.headers)}\n${body}` }));
      },
    ).on('error', reject);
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
    const paths = [
      '/', `/blogs/${blog.handle}`, `/blogs/${blog.handle}/tagged/leak-check`,
      `/blogs/${blog.handle}/${mine.handle}`, article, `/blogs/${blog.handle}.atom`,
      `/pages/${shown.handle}`, '/policies/privacy-policy',
      '/search', '/search?q=Written', '/search?q=Stored&type=article',
      `/search?q=${encodeURIComponent(EMAIL)}`, '/search/suggest?q=Stored',
      '/search/suggest.json?q=Stored&resources[type]=article,page',
      '/collections', '/collections/all', '/collections/all.atom', '/products/linen-shirt', '/cart',
      '/sitemap.xml', '/sitemap_article_1.xml', '/sitemap_blog_1.xml', '/sitemap_page_1.xml',
      '/sitemap_product_1.xml', '/sitemap_collection_1.xml', '/robots.txt', '/password', '/account/login',
      '/no-such-page', '/blogs/no-such-blog',
    ];
    // And whatever the site itself links to, so a new route type is read too.
    const linked = new Set(paths);
    for (const path of ['/', '/sitemap.xml', '/sitemap_article_1.xml', '/sitemap_page_1.xml']) {
      const { text } = await read(path);
      for (const [, found] of text.matchAll(/(?:href="|<loc>https?:\/\/[^/<]+)(\/[^"<#]*)/g)) linked.add(found);
    }

    const asked = [...linked].filter((path) => !/^\/(assets|files|cdn)\//.test(path)).slice(0, 120);
    const answered = {};
    for (const path of asked) {
      const { status, text } = await read(path);
      answered[path] = status;
      assert.ok(status < 500, `${path} answered ${status}`);
      const seen = text
        // A search page repeats what was searched for. That is the reader's own word.
        .replaceAll(path.includes('?q=zq-') ? /zq-owner[^"'<&\s]*/g : /$^/g, '');
      assert.ok(!seen.includes(LOCAL), `${path} shows the owner's address`);
      assert.ok(!seen.includes('staff-secret'), `${path} shows the owner's domain`);
    }
    // The pages that would carry a byline were really there, and carry the store.
    for (const path of [article, `/blogs/${blog.handle}`, `/blogs/${blog.handle}.atom`, `/pages/${shown.handle}`, '/sitemap.xml']) {
      assert.equal(answered[path], 200, path);
    }
    assert.ok((await read(article)).text.includes(storeName));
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

  test('the migration clears every address already stored as an author', async (t) => {
    if (!api) return t.skip();
    const file = await readFile(join(ROOT, 'migrations/0011_fix_staff_author_names.sql'), 'utf8');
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
