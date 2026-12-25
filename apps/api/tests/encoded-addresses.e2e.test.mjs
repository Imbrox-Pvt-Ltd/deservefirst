/**
 * apps/api · tests/encoded-addresses.e2e.test.mjs
 * One address in many spellings gets one answer.
 *
 * The router reads `%61pps`, and a whole `http://…` address, as the same route.
 * Every rule before it has to do so too: a module that is off, the limit on
 * requests, who may write from where, and what no cache may keep. Asked over a
 * bare socket, because a client library tidies an address before it sends it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { ROOT } from './stack.mjs';

const V = '2026-01';
const RECORD = join(tmpdir(), `deservefirst-routes-${process.pid}.json`);
/** Modules with no switch. */
const ALWAYS_ON = new Set(['auth', 'platform']);
const hex = (text) => [...text].map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');

describe('one address, many spellings', { skip: OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}` }, () => {
  let api;
  let crowd;
  let operator;
  let routes;
  let wide;
  const cookies = [];

  const ask = (target, { method = 'GET', headers = {}, body = '' } = {}) =>
    new Promise((resolve, reject) => {
      const socket = connect(api.port, '127.0.0.1');
      let text = '';
      socket.setEncoding('utf8').on('data', (chunk) => { text += chunk; }).on('error', reject).on('end', () => {
        const [head, ...rest] = text.split('\r\n\r\n');
        resolve({ status: Number(head.split(' ')[1]), cache: /^cache-control: (.*)$/im.exec(head)?.[1] ?? null, body: rest.join('') });
      });
      const sent = {
        host: `127.0.0.1:${api.port}`, connection: 'close', ...headers,
        ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}),
      };
      // `latin1` leaves each byte of an address as it was given.
      socket.write(`${method} ${target} HTTP/1.1\r\n${Object.entries(sent).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n${body}`, 'latin1');
    });
  /** Each session has a budget of its own, so many questions are shared between several. */
  let turn = 0;
  const asked = async (target, options = {}) => {
    for (;;) {
      const answer = await ask(target, { ...options, headers: { cookie: cookies[(turn += 1) % cookies.length], ...options.headers } });
      if (answer.status !== 429) return answer;
      await new Promise((done) => setTimeout(done, 500));
    }
  };
  /** The same route, as the router reads it. */
  const spellings = (path) => {
    const [, version, first, ...rest] = path.split('/');
    const tail = rest.map((part) => `/${part}`).join('');
    return [
      `/${version}/${hex(first[0])}${first.slice(1)}${tail}`,
      `/${hex(version[0])}${version.slice(1)}/${first}${tail}`,
      `/${hex(version).toUpperCase()}/${hex(first)}${tail}`,
      `http://127.0.0.1:${api.port}${path}`,
    ];
  };
  const seat = async (email) =>
    (await crowd.ask(null, 'POST', '/auth/login', { email, password: 'a-perfectly-fine-passphrase' })).cookie;
  /** Off with whatever needs it first, and on again the other way round. */
  const release = async (state) => {
    const list = async () => (await operator('GET', '/platform/module-states')).data;
    const wanted = (entry) => entry.releaseState !== state && !ALWAYS_ON.has(entry.moduleId);
    for (let left = (await list()).filter(wanted).length; left > 0;) {
      for (const { moduleId } of (await list()).filter(wanted)) {
        await operator('PUT', `/platform/module-states/${moduleId}`, { releaseState: state, reason: 'test' });
      }
      const now = (await list()).filter(wanted).length;
      if (now >= left) return now;
      left = now;
    }
    return 0;
  };

  before(async () => {
    api = await startOwnApi('spellings', {
      NODE_OPTIONS: `--require ${JSON.stringify(join(ROOT, 'apps/api/tests/recorded-routes.cjs'))}`,
      DF_TEST_ROUTES: RECORD,
      // Visitors are told apart by the address the proxy names, whatever `.env` says.
      TRUSTED_PROXIES: '127.0.0.1',
    });
    routes = JSON.parse(readFileSync(RECORD, 'utf8'));
    crowd = people(api.url);
    const cookie = await seat('operator@deservefirst.test');
    operator = (method, path, body) => crowd.ask(cookie, method, path, body);
    await release('public');
    for (let i = 0; i < 12; i += 1) {
      cookies.push(await seat('dev@acme.test'));
      await crowd.ask(cookies[i], 'POST', '/auth/switch-store', { storeId: 'seed-store-us' });
    }
    wide = cookies[0];
  });
  after(async () => {
    if (operator) await release('public');
    rmSync(RECORD, { force: true });
    await api?.stop();
  });

  test('a module that is off is off for every route it has, however it is asked for', async () => {
    assert.equal(await release('off'), 0, 'every module with a switch is off');
    const free = /^\/(graphql|stores|dev\/mail|partners(\/:partnerId(\/(module-access|requestable-permissions|search|staff.*|stores.*))?)?)$/;
    const guarded = routes.filter(({ url, asks }) => {
      if (!url.startsWith(`/${V}/`)) return false;
      const path = url.slice(V.length + 1);
      return !ALWAYS_ON.has(asks ?? path.split('/')[1]) && !free.test(path);
    });
    assert.ok(guarded.length > 300, `${guarded.length} routes`);

    const open = [];
    const check = async ({ method, url }) => {
      const path = url.replace(/:\w+|\*/g, 'x');
      const body = ['GET', 'HEAD', 'DELETE'].includes(method) ? '' : '{}';
      for (const target of [path, ...spellings(path)]) {
        const answer = await asked(target, { method, body });
        const refused = answer.status === 403 && (method === 'HEAD' || /not (available|enabled)|turned off|is off|disabled/i.test(answer.body));
        if (!refused || answer.cache !== 'no-store') open.push(`${method} ${target}: ${answer.status} ${answer.cache} ${answer.body.slice(0, 160)}`);
      }
    };
    const queue = [...guarded];
    await Promise.all(Array.from({ length: 12 }, async () => { while (queue.length) await check(queue.shift()); }));
    assert.equal(await release('public'), 0);
    assert.deepEqual(open.slice(0, 20), [], `${open.length} answers from ${guarded.length} routes`);
  });

  test('a private answer is kept by no cache, and an address with no route neither', async () => {
    for (const target of [`/${V}/auth/me`, ...spellings(`/${V}/auth/me`), '/nothing', `/${V}%2Fauth/me`, `//${V}/auth/me`, '/%zz']) {
      const answer = await asked(target);
      assert.equal(answer.cache, 'no-store', `${target}: ${answer.status}`);
    }
    assert.notEqual((await asked('/health')).cache, 'no-store');
  });

  test('an operator route, a signed-out visitor and another website are refused in every spelling', async () => {
    for (const target of [`/${V}/platform/jobs`, ...spellings(`/${V}/platform/jobs`)]) assert.equal((await asked(target)).status, 403, target);
    for (const target of [`/${V}/content/pages`, ...spellings(`/${V}/content/pages`)]) {
      assert.equal((await asked(target, { headers: { cookie: '' } })).status, 401, target);
    }
    for (const target of spellings(`/${V}/auth/switch-store`)) {
      const answer = await asked(target, { method: 'POST', body: '{"storeId":"seed-store-in"}', headers: { origin: 'https://shop.test' } });
      assert.equal(answer.status, 403, target);
    }
  });

  test('a whole address that names another host is refused, and does not choose a store', async () => {
    const shop = `acme-us.localhost:${api.port}`;
    const own = `127.0.0.1:${api.port}`;
    for (const [target, host] of [
      [`http://elsewhere.test/${V}/auth/me`, own], [`http://${shop}/`, own], [`http://${own}/${V}/auth/me`, shop], [`http://acme-in.localhost:${api.port}/`, shop],
    ]) {
      const answer = await asked(target, { headers: { host } });
      assert.deepEqual([answer.status, answer.cache], [400, 'no-store'], `${target} for ${host}`);
    }
    assert.equal((await asked(`http://${shop}/robots.txt`, { headers: { host: shop } })).status, 200);
  });

  test('an automation token does what it was issued for, however it asks', async () => {
    const person = await crowd.signUp('spelling');
    const partner = await person('POST', '/partners', { name: 'Spelling Partner', type: 'agency' });
    assert.ok(partner.data?.id, JSON.stringify(partner));
    const root = `/partners/${partner.data.id}/apps`;
    const app = await person('POST', root, { name: 'Speller', handle: `speller-${Date.now().toString(36)}`, redirectUris: ['https://app.example.com/back'] });
    assert.ok(app.data?.id, JSON.stringify(app));
    const made = await person('POST', `${root}/${app.data.id}/automation-tokens`, { label: 'CI', name: 'CI', capabilities: ['versions.write'] });
    const token = JSON.stringify(made).match(/dfa_[\w.-]+/)?.[0];
    assert.ok(token, JSON.stringify(made));
    const base = `/${V}${root}/${app.data.id}`;
    const deploy = (target) => asked(target, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${token}`, cookie: '' } });
    for (const target of [`${base}/versions`, `${base}/%76ersions`]) {
      const answer = await deploy(target);
      assert.ok([201, 422].includes(answer.status), `${target}: ${answer.status} ${answer.body}`);
    }
    for (const target of [`${base}/functions`, `${base}/%66unctions`]) {
      const answer = await deploy(target);
      assert.equal(answer.status, 403, `${target}: ${answer.status} ${answer.body}`);
      assert.match(answer.body, /functions\.write/, target);
    }
  });

  test('names in other scripts work encoded, as before', async () => {
    const as = (method, path, body) => crowd.ask(wide, method, path, body);
    const shop = { host: `acme-us.localhost:${api.port}` };
    const blog = await as('POST', '/content/blogs', { title: `Scripts ${Date.now().toString(36)}` });
    assert.equal(blog.status, 201, JSON.stringify(blog));
    for (const tag of ['أخبار', '新しい記事']) {
      const post = await as('POST', '/content/blog_posts', {
        blogId: blog.data.id, title: `About ${tag}`, body: '<p>x</p>', status: 'published', tags: [tag],
      });
      assert.equal(post.status, 201, JSON.stringify(post));
      const name = encodeURIComponent(tag);
      const list = `/blogs/${blog.data.handle}/tagged/`;
      for (const target of [list + name, list + name.toLowerCase(), `http://${shop.host}${list}${name}`]) {
        const page = await asked(target, { headers: shop });
        assert.equal(page.status, 200, target);
        assert.ok(page.body.includes(`About ${tag}`), target);
      }
      assert.equal((await asked(`/search?q=${name}`, { headers: shop })).status, 200);
      const other = await asked(`/${V}/content/pages/${name}`);
      assert.equal(other.status, 404, 'a name is an ordinary parameter in the API');
      assert.match(other.body, /"errors"/, 'answered by the route, not by the router');
    }
  });

  test('an app may do what its scopes say, and nothing in a module that is off, however it asks', async () => {
    const person = await crowd.signUp('app-spelling');
    const partner = await person('POST', '/partners', { name: 'App Spelling', type: 'agency' });
    const back = 'https://app.example.com/back';
    const made = await person('POST', `/partners/${partner.data.id}/apps`, {
      name: 'Reader', handle: `reader-${Date.now().toString(36)}`, appUrl: 'https://app.example.com',
      redirectUris: [back], requestedScopes: ['read_products'], distribution: 'public',
    });
    const app = `/partners/${partner.data.id}/apps/${made.data.id}`;
    const published = await person('PATCH', app, { status: 'published', version: made.data.version });
    assert.equal(published.status, 200, JSON.stringify(published));
    const granted = await crowd.ask(wide, 'POST', '/oauth/authorize', {
      clientId: made.data.clientId, redirectUri: back, scopes: ['read_products'], tokenType: 'offline',
    });
    assert.equal(granted.status, 200, JSON.stringify(granted));
    const exchanged = await fetch(`${api.url}/${V}/oauth/token`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: made.data.clientId, client_secret: made.data.clientSecret,
        code: granted.data.code, redirect_uri: granted.data.redirectUri,
      }),
    }).then((answer) => answer.json());
    const bearer = exchanged.access_token;
    assert.ok(bearer, JSON.stringify(exchanged));
    const deploy = await person('POST', `${app}/automation-tokens`, { label: 'CI', name: 'CI', capabilities: ['versions.write'] });
    const automation = JSON.stringify(deploy).match(/dfa_[\w.-]+/)[0];

    const with_ = (token, target, method = 'GET') => asked(target, {
      method, body: method === 'GET' ? '' : '{}', headers: { cookie: '', authorization: `Bearer ${token}` },
    });
    const every = async (token, method, path, verdict) => {
      for (const target of [`/${V}${path}`, ...spellings(`/${V}${path}`)]) {
        const answer = await with_(token, target, method);
        assert.ok(verdict(answer), `${method} ${target}: ${answer.status} ${answer.body.slice(0, 200)}`);
      }
    };
    const refused = ({ status }) => status === 403;
    await every(bearer, 'GET', '/catalog/products', ({ status }) => status === 200);
    for (const [method, path] of [
      ['POST', '/catalog/products'], ['GET', '/content/pages'], ['GET', '/customers/customers'], ['GET', '/files/files'],
      ['GET', '/partners'], ['GET', `${app}/versions`], ['POST', `${app}/versions`], ['GET', '/platform/jobs'],
    ]) await every(bearer, method, path, refused);
    for (const path of ['/catalog/products', '/content/pages', '/partners', '/platform/jobs']) await every(automation, 'GET', path, refused);

    assert.equal(await release('off'), 0);
    try {
      const off = ({ status, body }) => status === 403 && !/"data":[[{]/.test(body);
      await every(bearer, 'GET', '/catalog/products', off);
      await every(automation, 'POST', `${app}/versions`, off);
    } finally {
      assert.equal(await release('public'), 0);
    }
    await every(bearer, 'GET', '/catalog/products', ({ status }) => status === 200);
  });

  describe('a private store', () => {
    const SECRET = 'quillwort';
    /** What an uploaded picture is called: it says as much as a title does. */
    const PICTURE = `${SECRET}-plan`;
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    let picture;
    let owner;
    let shop;
    let storeId;
    let blog;
    const from = (address, target) => ask(target, { headers: { host: shop, 'x-forwarded-for': address } });
    let visitor = 0;
    const visit = async (target) => {
      const answer = await from(`198.51.100.${(visitor += 1) % 250}`, target);
      assert.notEqual(answer.status, 429, `${target}: refused for its number, which says nothing about the page`);
      return answer;
    };
    const access = async (change) => assert.equal((await owner('PUT', '/storefront/access', change)).status, 200);
    /** A page and a post with this in their addresses. Answers the handles they got. */
    const publish = async (handle) => {
      const about = { title: `Garden ${SECRET}`, handle, body: `<p>${SECRET}</p><img src="${picture}" alt="">` };
      const page = await owner('POST', '/content/pages', about);
      assert.equal(page.status, 201, JSON.stringify(page));
      const live = await owner('POST', `/content/pages/${page.data.id}/status`, { status: 'published', version: page.data.version });
      assert.equal(live.status, 200, JSON.stringify(live));
      const post = await owner('POST', '/content/blog_posts', { ...about, blogId: blog.id, status: 'published', tags: ['garden'] });
      assert.equal(post.status, 201, JSON.stringify(post));
      return [page.data.handle, post.data.handle];
    };
    /** One page asked for in the ways a gate and a router might read differently. */
    const ways = (path) => {
      const [address, query] = path.split('?');
      const tail = query ? `?${query}` : '';
      const parts = address.split('/').slice(1);
      return [
        path, `/%${parts[0].charCodeAt(0).toString(16)}${parts[0].slice(1)}${parts.slice(1).map((part) => `/${part}`).join('')}${tail}`,
        `/${parts.map(hex).join('/')}${tail}`, address.replaceAll('.', '%2E') + tail, `/${parts.join('%2F')}${tail}`,
        `/${encodeURIComponent(parts.map(hex).join('/'))}${tail}`, `${address}/${tail}`, `/${path}`, address.toUpperCase() + tail,
        `/en${path}`, `/x/..${path}`, `/assets/..${path}`, `/assets/%2e%2e${path}`, `/assets/..%2f${path.slice(1)}`,
        `/password/..${path}`, `/robots.txt/..${path}`, `/robots.txt;${path}`, `${address};x${tail}`,
        `http://${shop}${path}`, `HTTP://${shop}${path}`, `http://${shop}/${parts.map(hex).join('/')}${tail}`,
      ];
    };

    before(async () => {
      owner = await crowd.signUp('private-spelling');
      const handle = `sealed-${Date.now().toString(36)}`;
      shop = `${handle}.localhost:${api.port}`;
      const store = await owner('POST', '/stores', { name: 'Sealed', handle, type: 'live' });
      assert.equal(store.status, 201, JSON.stringify(store));
      storeId = store.data.id;
      assert.equal((await owner('POST', '/auth/switch-store', { storeId })).status, 200);
      blog = (await owner('POST', '/content/blogs', { title: 'Journal' })).data;
      const file = await owner('POST', '/files/files', { name: `${PICTURE}.png`, mimeType: 'image/png', contentBase64: PNG });
      assert.equal(file.status, 201, JSON.stringify(file));
      picture = file.data.url;
      await publish('garden');
      await access({ password: 'spring-2027' });
    });

    test('shows a visitor without the password nothing, however it is asked', async () => {
      const paths = [
        '/pages/garden', `/blogs/${blog.handle}`, `/blogs/${blog.handle}/garden`, `/blogs/${blog.handle}/tagged/garden`,
        `/blogs/${blog.handle}.atom`, '/sitemap.xml', '/search?q=garden', '/search/suggest.json?q=garden&resources[type]=page,article',
      ];
      await access({ state: 'open' });
      const shown = [];
      for (const path of paths) if ((await visit(path)).body.includes(path === '/sitemap.xml' ? '<sitemap' : SECRET)) shown.push(path);
      assert.deepEqual(shown, paths, 'there is something to hide');
      // Nobody is shown a list of files. Its owner is, and an open store shows the picture.
      assert.ok(JSON.stringify((await owner('GET', '/files/files')).data).includes(PICTURE));
      assert.ok((await visit('/pages/garden')).body.includes(PICTURE), 'the name is on the page');
      await access({ state: 'private' });

      const child = '/sitemap_pages_1.xml';
      for (const path of [...paths, child, `/${V}/content/pages`, `/${V}/files/files`, `/files/${storeId}/`]) {
        for (const target of ways(path)) {
          const answer = await visit(target);
          assert.ok(!answer.body.includes(SECRET) && !/<(sitemap|url|entry)>|\/pages\/garden</.test(answer.body), `${target}: ${answer.status}`);
          assert.ok(answer.status !== 200 || /not open|name="password"/i.test(answer.body), `${target}: 200 ${answer.body.slice(0, 200)}`);
        }
      }
      for (const target of [`/${V}/files/files`, ...spellings(`/${V}/files/files`)]) {
        assert.equal((await asked(target, { headers: { cookie: '' } })).status, 401, target);
        const elsewhere = await asked(target);
        assert.ok(elsewhere.status === 200 && !elsewhere.body.includes(SECRET), `another store's own list, ${target}`);
      }
    });

    test('and an open one counts every search it answers', async () => {
      await access({ state: 'open' });
      const kinds = [...new Set([...ways('/search?q=garden'), ...ways('/search/suggest.json?q=garden&resources[type]=page')])];
      let free = 0;
      for (const [i, target] of kinds.entries()) {
        const answers = await Promise.all(Array.from({ length: 60 }, () => from(`203.0.113.${i + 1}`, target)));
        const found = answers.filter(({ status, body }) => status === 200 && body.includes(SECRET)).length;
        assert.ok(found <= 45, `${target}: ${found} of 60 searches answered`);
        if (found > 0) assert.ok(answers.some(({ status }) => status === 429), target);
        else free += 1;
      }
      assert.ok(free < kinds.length, 'some of them are searches');
    });

    test('names stored in other scripts open, and are hidden, like any other', async (t) => {
      const stamp = Date.now().toString(36);
      const records = [];
      const unread = [];
      for (const word of ['مقال-جديد', '新しい記事']) {
        const handle = `${word}-${stamp}`;
        const stored = await publish(handle);
        if (!stored.includes(handle)) return t.skip('a handle keeps only a-z here');
        assert.deepEqual(stored, [handle, handle]);
        const name = encodeURIComponent(handle);
        // Its bytes, as nobody's browser sends them: not an address at all.
        unread.push(`/pages/${Buffer.from(handle).toString('latin1')}`);
        records.push(...[name, name.toLowerCase()].flatMap((one) => [`/pages/${one}`, `/blogs/${blog.handle}/${one}`, `http://${shop}/pages/${one}`]));
      }
      await access({ state: 'open' });
      for (const target of records) {
        const answer = await visit(target);
        assert.ok(answer.status === 200 && answer.body.includes(SECRET), `open ${target}: ${answer.status}`);
      }
      for (const target of unread) assert.equal((await visit(target)).status, 400, target);
      await access({ state: 'private' });
      for (const target of records) {
        const answer = await visit(target);
        assert.ok(!answer.body.includes(SECRET), `private ${target}: ${answer.status}`);
      }
    });
  });

  test('looking for an address is counted, whatever is asked for', async () => {
    const flood = async (target, headers) => {
      const answers = await Promise.all(Array.from({ length: 160 }, () => ask(target, { headers }).catch(() => ({ status: 0 }))));
      return answers.filter(({ status }) => status === 429).length;
    };
    // One made-up token each: whoever spent one budget does not spend the next.
    for (const [i, target] of [`/${V}/auth/methods`, ...spellings(`/${V}/auth/methods`), '/nothing/here', `/${V}/nothing`].entries()) {
      assert.ok((await flood(target, { authorization: `Bearer spelling-${i}` })) > 0, target);
    }
    assert.equal(await flood('/health', {}), 0);

    const attempts = [];
    for (const target of [...spellings(`/${V}/auth/login`), ...spellings(`/${V}/auth/login`), ...spellings(`/${V}/auth/login`), ...spellings(`/${V}/auth/login`)]) {
      attempts.push((await ask(target, { method: 'POST', body: '{"email":"dev@acme.test","password":"wrong"}' })).status);
    }
    assert.ok(attempts.includes(429), `sign-in is one budget: ${attempts}`);
  });
});
