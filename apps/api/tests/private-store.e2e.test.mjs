/**
 * apps/api · tests/private-store.e2e.test.mjs
 * A store as its owner gets it, private, then opened and closed again, against
 * a running API.
 *
 * What only a running API shows: that creating a store leaves it private, that
 * the row an owner changes is the row the next visitor is answered from, and
 * who may change it.
 *
 * RUNS ONLY WHEN `API_TEST_URL` NAMES A STACK, for the reason `stack.mjs`
 * gives: this suite writes. It makes its own person and store.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { before, test } from 'node:test';

import { apiBaseUrl, skipNote } from './stack.mjs';

const BASE = apiBaseUrl();
const V = '2026-01';
const SIGN_IN = 'a-perfectly-fine-passphrase';

let reachable = false;
let owner;
let handle;

const api = (cookie) => async (method, path, body) => {
  const response = await fetch(`${BASE}/${V}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
};

/** By Host header, because that is what selects a store. */
const visit = (path, { cookie, form } = {}) =>
  new Promise((resolve, reject) => {
    const url = new URL(BASE);
    const body = form ? new URLSearchParams(form).toString() : null;
    const host = `${handle}.localhost:${url.port}`;
    const call = httpRequest(
      {
        host: url.hostname, port: url.port, path, method: form ? 'POST' : 'GET',
        headers: {
          host,
          ...(cookie ? { cookie } : {}),
          ...(form
            ? { origin: `http://${host}`, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) }
            : {}),
        },
      },
      (response) => {
        let text = '';
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: text }));
      },
    );
    call.on('error', reject);
    call.end(body ?? undefined);
  });

const isPasswordPage = (response) => /<input[^>]*name="password"/.test(response.body);

before(async () => {
  if (BASE === null) return console.log(skipNote('running API', 'API_TEST_URL'));
  reachable = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
  if (!reachable) return console.log(`      (skipped — no API at ${BASE})`);

  const stamp = Date.now().toString(36);
  handle = `private-${stamp}`;
  const email = `${handle}@example.test`;
  const anyone = api();
  const { rid } = (await anyone('POST', '/auth/login', { email })).body.data;
  assert.equal((await anyone('POST', '/auth/login', { rid, newPassword: SIGN_IN })).status, 200);
  const again = (await anyone('POST', '/auth/login', { email })).body.data.rid;
  const signedIn = await anyone('POST', '/auth/login', { rid: again, email, password: SIGN_IN });
  owner = api(/df_session=[^;]+/.exec(signedIn.cookie)[0]);

  const created = await owner('POST', '/stores', { name: 'Quiet Pages', handle, type: 'live' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await owner('POST', '/auth/switch-store', { storeId: created.body.data.id })).status, 200);
});

const check = (name, body) => test(name, (t) => (reachable ? body(t) : t.skip()));

const access = async (change) => {
  const response = await owner('PUT', '/storefront/access', change);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.data;
};

check('a store is private from the moment it is created', async () => {
  assert.deepEqual((await owner('GET', '/storefront/access')).body.data, {
    state: 'private', hasPassword: false, message: null, version: 1,
  });
  for (const path of ['/', '/blogs/news', '/search?q=a']) {
    const response = await visit(path);
    assert.equal(response.status, 200, path);
    // With no password set there is nothing to type, so no box asks for one.
    assert.match(response.body, /not open|private/i, path);
    assert.ok(!isPasswordPage(response), path);
    assert.equal(response.headers['cache-control'], 'private, no-store', path);
    assert.match(response.headers['x-robots-tag'], /noindex/, path);
  }
  for (const path of ['/sitemap.xml', '/blogs/news.atom']) {
    assert.equal((await visit(path)).status, 404, path);
  }
  assert.match((await visit('/robots.txt')).body, /Disallow: \/$/m);
});

check('the password lets a visitor in until it is changed', async () => {
  const saved = await access({ password: 'spring-2027', message: 'We open in May.' });
  assert.equal(saved.hasPassword, true);
  assert.ok(!JSON.stringify(saved).includes('spring-2027'));
  assert.match((await visit('/')).body, /We open in May\./);

  assert.equal((await visit('/password', { form: { password: 'winter-2027' } })).status, 422);
  const entered = await visit('/password', { form: { password: 'spring-2027', return_to: '/search' } });
  assert.equal(entered.status, 303);
  assert.equal(entered.headers.location, '/search');
  const cookie = String(entered.headers['set-cookie']).split(';')[0];
  assert.ok(!isPasswordPage(await visit('/', { cookie })));

  await access({ password: 'spring-2028' });
  assert.ok(isPasswordPage(await visit('/', { cookie })));
});

check('opening and closing the store is true for the very next visitor', async () => {
  for (let round = 0; round < 3; round += 1) {
    await access({ state: 'open' });
    assert.ok(!isPasswordPage(await visit('/')));
    assert.equal((await visit('/sitemap.xml')).status, 200);
    await visit('/');
    await access({ state: 'private' });
    assert.ok(isPasswordPage(await visit('/')));
    assert.equal((await visit('/sitemap.xml')).status, 404);
  }
});

check('nobody signed out may read or change it', async () => {
  for (const [method, change] of [['GET'], ['PUT', { state: 'open' }]]) {
    const { status } = await api()(method, '/storefront/access', change);
    assert.ok(status >= 400 && status < 500, `${method} ${status}`);
  }
  assert.ok(isPasswordPage(await visit('/')));
});

check('a change made from an old screen is refused', async () => {
  const response = await owner('PUT', '/storefront/access', { state: 'open', expectedVersion: 1 });
  assert.equal(response.status, 409);
  assert.ok(isPasswordPage(await visit('/')));
});
