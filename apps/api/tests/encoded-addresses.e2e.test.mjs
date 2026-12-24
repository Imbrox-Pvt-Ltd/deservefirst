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
      socket.write(`${method} ${target} HTTP/1.1\r\n${Object.entries(sent).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n${body}`);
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
    const free = /^\/(graphql|stores|dev\/mail|partners(\/:partnerId(\/(module-access|search|staff.*|stores.*))?)?)$/;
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
