/**
 * apps/api · tests/render-marks.e2e.test.mjs
 * Three stores on two render threads, each with a word of its own in everything
 * it has: no page ever carries another store's word.
 *
 * A thread remembers themes, settings, menus and texts between pages, and one
 * store's page can end halfway and be followed at once by another store's on
 * the same thread. `thread-diary.cjs` says that this did happen here.
 * `RENDER_MARKS_SECONDS` makes it last longer.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { askerOf, before, HANG, merchantOf, onlyLive } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const require = createRequire(import.meta.url);
const SECONDS = Number(process.env.RENDER_MARKS_SECONDS ?? 10);
const WORDS = { quagga: ['en-US', 'fr'], axolotl: ['en-US', 'fr', 'de'], pangolin: ['en-US'] };

/** Ends the page halfway and leaves the thread alive; the other takes the thread with it. */
const TOO_MUCH = `{% assign s = 'xxxxxxxxxxxxxxxx' %}{% for i in (1..40) %}{% assign s = s | append: s %}{% endfor %}{{ s }}`;
const inJson = (change) => (source) => JSON.stringify(change(JSON.parse(source)));

/** Says the word from every place a theme can take it from. */
const themeOf = (word) => ({
  'config/settings_schema.json': inJson((groups) => [...groups, { name: 'Mark', settings: [{ type: 'text', id: 'mark', label: 'Mark' }] }]),
  'config/settings_data.json': inJson((data) => ({ ...data, current: { ...data.current, mark: `${word}-setting` } })),
  'locales/en.default.json': inJson((texts) => ({ ...texts, mark: { own: `${word}-english` } })),
  'locales/fr.json': inJson((texts) => ({ ...texts, mark: { own: `${word}-french` } })),
  'layout/theme.liquid': before(
    `<!--marks {{ settings.mark }}|{{ shop.name }}|{{ 'mark.own' | t }}|{% for l in linklists['main-menu'].links %}{{ l.title }}{% endfor %}|{{ articles['news/the-post'].title }}|{{ leftover }}-->`,
  ),
  'sections/main-page.liquid': before(onlyLive(`{% assign leftover = settings.mark %}
{% if page.handle == 'stops' %}${TOO_MUCH}{% elsif page.handle == 'hangs' %}${HANG}{% elsif page.handle == 'fails' %}{% render 'no-such-snippet' %}{% endif %}`)),
});

test('no page carries what belongs to another store', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 + SECONDS * 1000 }, async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'df-marks-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const diary = join(folder, 'diary');
  const api = await startOwnApi('marks', {
    DF_RENDER_THREADS: '2',
    THREAD_DIARY: diary,
    NODE_OPTIONS: `--require ${JSON.stringify(join(ROOT, 'apps/api/tests/thread-diary.cjs'))}`,
  });
  t.after(() => api.stop());
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const elsewhere = await createMysqlPool(api.database);
  t.after(() => elsewhere.end());

  const ask = askerOf(api);
  const stamp = Date.now().toString(36);
  const stores = [];
  for (const [word, locales] of Object.entries(WORDS)) {
    const email = `${word}-${stamp}@example.test`;
    const password = 'a-perfectly-fine-passphrase';
    const send = (body) => ask('127.0.0.1', '/2026-01/auth/login', { method: 'POST', body });
    const { rid } = JSON.parse((await send({ email })).body).data;
    assert.equal((await send({ rid, newPassword: password })).status, 200);
    const { admin, wear } = await merchantOf(ask, { email, password });
    const ok = async (...call) => {
      const answer = await admin(...call);
      assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 400)}`);
      return answer.data;
    };
    const listed = (data) => (Array.isArray(data) ? data : (data.nodes ?? data.items));
    const store = await ok('POST', '/stores', { name: `${word}-shop`, handle: `${word}-${stamp}`, type: 'live' });
    await elsewhere.query('UPDATE stores SET locales = ? WHERE id = ?', [JSON.stringify(locales), store.id]);
    await ok('POST', '/auth/switch-store', { storeId: store.id });
    await ok('PUT', '/storefront/access', { state: 'open' });

    // The same addresses in every store, so an answer cannot be told by its address.
    const news = listed(await ok('GET', '/content/blogs')).find(({ handle }) => handle === 'news')
      ?? (await ok('POST', '/content/blogs', { title: `${word}-blog`, handle: 'news' }));
    const post = await ok('POST', '/content/blog_posts', {
      blogId: news.id, title: `${word}-post`, handle: 'the-post', body: `<p>${word}-body</p>`, tags: [word], status: 'published',
    });
    if (locales.includes('fr')) {
      await ok('PATCH', `/content/blog_posts/${post.id}/translations`, { locale: 'fr', values: { title: `${word}-billet`, body: `<p>${word}-corps</p>` } });
    }
    for (const handle of ['the-page', 'stops', 'hangs', 'fails']) {
      const page = await ok('POST', '/content/pages', { title: `${word} ${handle}`, handle, body: `<p>${word}-text</p>` });
      await ok('POST', `/content/pages/${page.id}/status`, { version: page.version, status: 'published' });
    }
    const items = [{ id: 'mark', title: `${word}-menu`, target: 'http', url: `https://${word}.example` }];
    const main = listed(await ok('GET', '/content/menus')).find(({ handle }) => handle === 'main-menu');
    if (main) {
      const { version } = await ok('GET', `/content/menus/${main.id}`);
      await ok('PATCH', `/content/menus/${main.id}`, { version, items });
    } else await ok('POST', '/content/menus', { title: 'Main', handle: 'main-menu', items });
    // Its page `fails` asks for a snippet that is not there.
    await wear(themeOf(word), undefined, true);
    stores.push({ word, locales, id: store.id, host: `${word}-${stamp}.localhost` });
  }

  const seen = { pages: 0, marked: 0, refused: 0 };
  /** What another store left in an answer, or null. */
  const strange = ({ word }, { body, headers }) => {
    const all = `${body}\n${JSON.stringify(headers)}`.toLowerCase();
    return Object.keys(WORDS).find((other) => other !== word && all.includes(other)) ?? null;
  };
  const visit = async (store, path, language) => {
    // An outcome in the address keeps the page out of the page cache.
    const answer = await ask(store.host, `${path}${path.includes('?') ? '&' : '?'}posted=sent`, {});
    seen.pages += 1;
    assert.equal(strange(store, answer), null, `${store.word}${path} carries another store's word`);
    const marks = /<!--marks (.*?)-->/.exec(answer.body)?.[1];
    if (marks === undefined) {
      seen.refused += 1;
      return;
    }
    seen.marked += 1;
    const { word } = store;
    const french = language === 'fr';
    assert.equal(
      marks,
      [`${word}-setting`, `${word}-shop`, `${word}-${french ? 'french' : 'english'}`, `${word}-menu`, `${word}-${french ? 'billet' : 'post'}`, ''].join('|'),
      `${word}${path}`,
    );
  };

  const until = performance.now() + SECONDS * 1000;
  const walk = async (store, start) => {
    const plain = ['/', '/blogs/news', '/blogs/news/the-post', '/pages/the-page', '/search?q=post', '/no/such/page'];
    const prefixes = store.locales.map((locale) => (locale === 'en-US' ? '' : `/${locale}`));
    for (let index = start; performance.now() < until; index++) {
      const prefix = prefixes[index % prefixes.length];
      await visit(store, `${prefix}${plain[index % plain.length]}`.replace(/(.)\/$/, '$1'), prefix.slice(1));
      // One that ends halfway, and then a good one of the same template, or it would be rested.
      if (index % 5 === 0) await visit(store, '/pages/stops', '');
      if (index % 5 === 0) await visit(store, '/pages/the-page', '');
      if (index % 7 === 0) await visit(store, '/pages/fails', '');
    }
  };
  const hang = async (store, wait) => {
    await new Promise((done) => setTimeout(done, wait));
    while (performance.now() < until) {
      await visit(store, '/pages/hangs', '');
      await new Promise((done) => setTimeout(done, 6_000));
    }
  };
  await Promise.all(stores.flatMap((store, index) => [walk(store, index), walk(store, index + 3), hang(store, 500 + index * 2_000)]));

  const counted = { given: 0, changed: 0, afterStopped: 0, threads: new Set(), ended: 0 };
  const last = new Map();
  for (const line of readFileSync(diary, 'utf8').trim().split('\n')) {
    const [thread, what, about, path] = line.split(' ');
    const previous = last.get(thread);
    if (what === 'ends') {
      previous.how = about;
      continue;
    }
    counted.given += 1;
    counted.threads.add(thread);
    if (previous && previous.store !== about) {
      counted.changed += 1;
      if (previous.how === 'limited') counted.afterStopped += 1;
    }
    last.set(thread, { store: about, path, how: null });
  }
  for (const { how, path } of last.values()) if (how === null && path.includes('hangs')) counted.ended += 1;
  t.diagnostic(JSON.stringify({ ...seen, ...counted, threads: counted.threads.size }));
  assert.ok(seen.marked > SECONDS * 5, `only ${seen.marked} pages were made`);
  assert.ok(counted.changed > SECONDS, 'threads went from one store to another');
  assert.ok(counted.afterStopped > 3, 'pages that ended halfway were followed by another store’s');
  assert.ok(counted.ended > 0, 'threads were stopped for good and replaced');
});
