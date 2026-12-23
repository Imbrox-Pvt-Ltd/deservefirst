/**
 * apps/api · tests/any-script-addresses.e2e.test.mjs
 * Posts, pages, blogs, types and entries named in any script, over HTTP: made,
 * opened, linked, listed, renamed, and asked for in every spelling there is.
 *
 * nginx hands an address on as it came, or reads it and spells it again, by how
 * it is set up. Both stand in front of the API here.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const shop = 'acme-us.localhost';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let pool;
let ask;
let owner;
let asItCame;
let decoding;
const proxies = [];

const ok = async (method, path, body) => {
  const answer = await owner.admin(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
/** As a browser spells it. */
const sent = (path) => new URL(path, 'http://a.test').pathname;
const visit = (path) => ask(shop, path);
const goesTo = async (path) => {
  const { status, headers } = await visit(path);
  return [status, headers.location && new URL(headers.location, 'http://x').pathname];
};
/** A proxy in front of the API: `spell` is what it makes of an address before it asks for it. */
const proxy = async (spell) => {
  const server = http.createServer((request, response) => {
    http.get({ host: '127.0.0.1', port: api.port, path: spell(request.url), headers: request.headers }, (answer) => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
    });
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  proxies.push(server);
  const through = askerOf({ port: server.address().port });
  return async (path) => (await through(shop, path)).status;
};
const canonicalOf = ({ body }) => /<link rel="canonical" href="([^"]+)"/.exec(body)?.[1];
const sitemaps = async () => {
  const { body } = await visit('/sitemap.xml');
  const files = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => new URL(loc).pathname);
  return (await Promise.all(files.map(async (file) => (await visit(file)).body))).join('\n');
};

const newPage = async (title, more = {}) => {
  const page = await ok('POST', '/content/pages', { title, body: '<p>Text</p>', ...more });
  await ok('POST', `/content/pages/${page.id}/status`, { version: page.version, status: 'published' });
  return ok('GET', `/content/pages/${page.id}`);
};
const newPost = (title, more = {}) =>
  ok('POST', '/content/blog_posts', { title, body: '<p>Text</p>', status: 'published', ...more });

before(async () => {
  if (skip) return;
  api = await startOwnApi('_script', {});
  await forgetContentTypes(api);
  pool = await createMysqlPool(api.database);
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: 'seed-store-us' });
  await owner.admin('PUT', '/storefront/access', { state: 'open' });
  asItCame = await proxy((url) => url);
  // As nginx does it: read once, dots and slashes settled, then only what must be is encoded.
  decoding = await proxy((url) => encodeURI(decodeURIComponent(url)).replace(/%[0-9A-F]{2}/g, (byte) => byte.toLowerCase()));
});

after(async () => {
  for (const server of proxies) server.close();
  await pool?.end();
  await api?.stop();
});

for (const [script, word, handle] of [
  ['Japanese', `東京の春 ${run}`, `東京の春-${run}`],
  ['Russian', `Новости и йод ${run}`, `новости-и-йод-${run}`],
  ['Hindi', `हिन्दी में ${run}`, `हिन्दी-में-${run}`],
  ['Persian', `می\u200cخواهم ${run}`, `میخواهم-${run}`],
]) {
  test(`${script}: a page, a post in its blog and an entry in its type each open at their title`, { skip }, async () => {
    const page = await newPage(word);
    assert.equal(page.handle, handle);
    const blog = await ok('POST', '/content/blogs', { title: `${word} b` });
    assert.equal(blog.handle, `${handle}-b`);
    const post = await newPost(word, { blogId: blog.id });
    assert.equal((post.post ?? post).handle, handle);
    const type = await ok('POST', '/content/metaobject-definitions', {
      type: `s_${run}_${script.toLowerCase()}`, name: word, fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }],
      displayNameKey: 'name', settings: { hasPages: true, address: `${handle}-t` },
    });
    const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: word }, status: 'published' });
    assert.equal(entry.handle, handle);

    const paths = [`/pages/${handle}`, `/blogs/${blog.handle}`, `/blogs/${blog.handle}/${handle}`, `/pages/${handle}-t`, `/pages/${handle}-t/${handle}`];
    const listed = await sitemaps();
    for (const path of paths) {
      const address = sent(path);
      const answer = await visit(address);
      assert.equal(answer.status, 200, path);
      assert.equal(new URL(canonicalOf(answer)).pathname, address);
      assert.ok(canonicalOf(answer).endsWith(address), 'the canonical address is encoded');
      assert.ok(answer.headers.link.includes(`${address}>`));
      assert.ok(listed.includes(`${address}</loc>`), `${path} in the sitemap`);
      // Whatever the proxy does with it, nobody is sent round.
      assert.equal(await asItCame(address), 200);
      assert.equal(await decoding(address), 200);
    }
    // eslint-disable-next-line no-control-regex
    assert.ok(!/<loc>[^<]*[^\u0000-\u007f]/.test(listed));

    const inBlog = await visit(sent(`/blogs/${blog.handle}`));
    assert.ok(inBlog.body.includes(sent(`/blogs/${blog.handle}/${handle}`)), 'the blog links to its post');
    for (const feed of [`/blogs/${blog.handle}`, `/pages/${handle}-t`]) {
      const { status, body } = await visit(`${sent(feed)}.atom`);
      assert.equal(status, 200);
      assert.ok(body.includes(`${sent(feed)}/${sent(`/${handle}`).slice(1)}"`), `${feed}.atom links to what it lists`);
    }
  });
}

test('every other spelling is sent to the one address, once', { skip }, async () => {
  await newPage(`Ёлка が ${run}`);
  const address = sent(`/pages/ёлка-が-${run}`);
  assert.deepEqual(await goesTo(sent(`/pages/${`ёлка-が-${run}`.normalize('NFD')}`)), [301, address]);
  assert.deepEqual(await goesTo(sent(`/pages/ЁЛКА-が-${run}`)), [301, address]);
  assert.equal((await visit(address.replace(/%[0-9A-F]{2}/g, (byte) => byte.toLowerCase()))).status, 200);
  const { headers } = await visit(`${sent(`/pages/ЁЛКА-が-${run}`)}?utm_source=x`);
  assert.ok(headers.location.endsWith('?utm_source=x'));
});

test('malformed, doubly encoded and hidden parts open nothing', { skip }, async () => {
  await newPage(`новое ${run}`);
  const word = sent('/новое').slice(1);
  for (const path of [
    `/pages/${word.slice(0, -3)}-${run}`, `/pages/${word.replaceAll('%', '%25')}-${run}`, `/pages/${word}%2F-${run}`,
    `/pages/${word}%00-${run}`, `/pages/${word}-${run}%2F`, `/pages/%2E%2E%2Fpages%2F${word}-${run}`,
    `/pages/${word}%E2%80%8D-${run}`, `/pages/%E2%80%AE${word}-${run}`, `/pages/%C0%AF${word}-${run}`,
  ]) {
    const { status } = await visit(path);
    assert.ok([400, 404].includes(status), `${path}: ${status}`);
    assert.ok([400, 404].includes(await asItCame(path)), `${path} through a proxy`);
  }
});

test('letters the database holds to be one get a number, and each opens its own', { skip }, async () => {
  const first = await newPage(`か ${run}`);
  const second = await newPage(`が ${run}`);
  assert.deepEqual([first.handle, second.handle], [`か-${run}`, `が-${run}-2`]);
  assert.equal((await visit(sent(`/pages/が-${run}`))).status, 404);
  assert.equal((await visit(sent(`/pages/が-${run}-2`))).status, 200);
  const twins = await Promise.all([1, 2, 3].map(() => ok('POST', '/content/pages', { title: `まつり ${run}` })));
  assert.equal(new Set(twins.map(({ handle }) => handle)).size, 3);
});

test('a renamed page keeps its old address, and a rule somebody typed still answers', { skip }, async () => {
  const page = await newPage(`Старое ${run}`);
  const old = sent(`/pages/старое-${run}`);
  await visit(old);
  const renamed = await ok('PATCH', `/content/pages/${page.id}`, { version: page.version, handle: `Новое имя ${run}` });
  const now = sent(`/pages/новое-имя-${run}`);
  assert.equal(renamed.handle, `новое-имя-${run}`);
  assert.deepEqual(await goesTo(old), [301, now]);
  assert.equal((await visit(now)).status, 200);

  await newPage(`Creme ${run}`);
  await ok('POST', '/storefront/url-redirects', { from: `/pages/crème-${run}`, to: `/pages/creme-${run}` });
  assert.deepEqual(await goesTo(sent(`/pages/crème-${run}`)), [301, `/pages/creme-${run}`]);
  assert.deepEqual(await goesTo(sent(`/pages/CRÈME-${run}`)), [301, `/pages/creme-${run}`]);
});

test('saving again leaves an address alone, and a long title fits', { skip }, async () => {
  const page = await newPage(`Имя ${run}`);
  await pool.query('UPDATE pages SET handle = ? WHERE id = ?', [`Old_Style-${run}`, page.id]);
  const saved = await ok('PATCH', `/content/pages/${page.id}`, { version: page.version, title: 'Другое', handle: `Old_Style-${run}` });
  assert.equal(saved.handle, `Old_Style-${run}`);

  const [one, two] = [await newPage(`${'長'.repeat(120)}`), await newPage(`${'長'.repeat(120)}`)];
  assert.ok(Buffer.byteLength(two.handle) <= 255 && one.handle !== two.handle);
  for (const { handle } of [one, two]) assert.equal((await visit(sent(`/pages/${handle}`))).status, 200);
  const moved = await ok('PATCH', `/content/pages/${one.id}`, { version: one.version, handle: `short-${run}` });
  assert.deepEqual(await goesTo(sent(`/pages/${one.handle}`)), [301, `/pages/${moved.handle}`]);
});

test('addresses brought from another site, copies and comments work in any script', { skip }, async () => {
  const page = await newPage(`Импорт ${run}`);
  const now = sent(`/pages/импорт-${run}`);
  await ok('POST', '/storefront/url-redirects/import', {
    csv: `Redirect from,Redirect to\n/старый/адрес-${run},/pages/импорт-${run}\n${sent(`/старый/другой-${run}`)},${now}\n`,
  });
  for (const from of [`/старый/адрес-${run}`, `/старый/другой-${run}`]) assert.deepEqual(await goesTo(sent(from)), [301, now]);

  const copy = await ok('POST', `/content/pages/${page.id}/duplicate`, {});
  assert.ok(copy.handle.startsWith('импорт-') && copy.handle !== page.handle);

  const blog = await ok('POST', '/content/blogs', { title: `Речь ${run}`, commentPolicy: 'open' });
  await newPost(`Привет ${run}`, { blogId: blog.id });
  const post = sent(`/blogs/${blog.handle}/привет-${run}`);
  const said = await ask(shop, `${post}/comments`, { form: { author: 'A', email: 'a@example.test', body: 'Hello' } });
  assert.ok([302, 303].includes(said.status), `${said.status}`);
  const { pathname } = new URL(said.headers.location, 'http://x');
  assert.equal(pathname, post);
  assert.equal((await visit(pathname)).status, 200);
});
