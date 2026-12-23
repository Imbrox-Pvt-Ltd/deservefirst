/**
 * apps/api · tests/platform-tenancy.e2e.test.mjs
 * Suspending a store or a person, against a running API.
 *
 * What matters here is reach, which no unit test can show: whether "suspended"
 * stops the admin, the storefront and an open session on the next request.
 *
 * An API of its own, because it suspends the seeded store too. On the shared one
 * whichever suite was working in that store was refused, a different one each run.
 * SKIPPED unless `API_TEST_URL` names a stack (**B82-017**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { skipNote } from './stack.mjs';

let BASE = null;
let api = null;
const V = '2026-01';
const PASSWORD = 'a-perfectly-fine-passphrase';
const OPERATOR = 'operator@deservefirst.test';

let reachable = false;
let operator;
let owner;
let ownerEmail;
let ownerId;
let store;

const read = async (response) => ({ status: response.status, body: await response.json() });

const seat = (cookie) => {
  const headers = cookie ? { cookie } : {};
  const send = (method, path, body = {}) =>
    fetch(`${BASE}/${V}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }).then(read);
  return {
    get: (path) => fetch(`${BASE}/${V}${path}`, { headers }).then(read),
    post: (path, body) => send('POST', path, body),
    patch: (path, body) => send('PATCH', path, body),
    put: (path, body) => send('PUT', path, body),
  };
};

const post = (path, body) =>
  fetch(`${BASE}/${V}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function signIn(email) {
  const lookup = await (await post('/auth/login', { email })).json();
  const response = await post('/auth/login', { rid: lookup.data.rid, email, password: PASSWORD });
  const match = /df_session=([^;]+)/.exec(response.headers.get('set-cookie') ?? '');
  return match ? seat(`df_session=${match[1]}`) : null;
}

/** By Host header, because that is what selects a store. */
const visit = (handle, { path = '/', method = 'GET', language = 'en' } = {}) =>
  new Promise((resolve, reject) => {
    const url = new URL(BASE);
    const call = httpRequest(
      {
        host: url.hostname, port: url.port, path, method,
        headers: { host: `${handle}.localhost:${url.port}`, 'accept-language': language },
      },
      (response) => {
        let body = '';
        response.on('data', (chunk) => (body += chunk));
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
      },
    );
    call.on('error', reject);
    call.end();
  });

before(async () => {
  if (!OWN_API_WANTED) return void console.log(skipNote('running API', OWN_API_NEEDS));
  api = await startOwnApi('_tenancy');
  BASE = api.url;
  reachable = true;

  const stamp = Date.now().toString(36);
  ownerEmail = `tenancy-${stamp}@example.test`;
  const { data: flow } = await (await post('/auth/login', { email: ownerEmail })).json();
  assert.equal((await post('/auth/login', { rid: flow.rid, newPassword: PASSWORD })).status, 200);

  owner = await signIn(ownerEmail);
  const created = await owner.post('/stores', { name: `Tenancy ${stamp}`, handle: `tenancy-${stamp}`, type: 'development' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  store = { id: created.body.data.id, handle: `tenancy-${stamp}`, name: `Tenancy ${stamp}` };
  assert.equal((await owner.post('/auth/switch-store', { storeId: store.id })).status, 200);

  operator = await signIn(OPERATOR);
  ownerId = (await owner.get('/auth/session')).body.data.userId;
});

after(() => api?.stop());

const check = (name, body) => test(name, (t) => (reachable ? body(t) : t.skip()));

describe('who may ask', () => {
  const routes = [
    ['get', () => '/platform/stores'],
    ['get', () => `/platform/stores/${store.id}`],
    ['post', () => `/platform/stores/${store.id}/suspension`],
    ['get', () => '/platform/users'],
    ['post', () => `/platform/users/${ownerId}/suspension`],
  ];
  for (const [method, path] of routes) {
    check(`${method} ${String(path).slice(6)} refuses a merchant and a stranger`, async () => {
      const body = { suspend: true, reason: 'No authority to do this.' };
      assert.equal((await owner[method](path(), body)).status, 403);
      assert.equal((await seat(null)[method](path(), body)).status, 403);
    });
  }

  check('and none of those refusals changed anything', async () => {
    const { data } = (await operator.get(`/platform/stores/${store.id}`)).body;
    assert.equal(data.status, 'active');
    assert.deepEqual(data.history, []);
    assert.equal((await owner.get('/auth/session')).body.data.userId, ownerId);
  });
});

describe('finding stores and people', () => {
  check('a store row is exactly the shape the store picker reads', async () => {
    const found = await operator.get(`/platform/stores?query=${store.handle}`);
    assert.equal(found.status, 200);
    assert.equal(found.body.data.length, 1);
    assert.deepEqual(Object.keys(found.body.data[0]).sort(), [
      'createdAt', 'handle', 'id', 'name', 'organizationName', 'status',
    ]);
  });

  check('pages forward and back without repeating or losing a store', async () => {
    const all = (await operator.get('/platform/stores?limit=250')).body.data.map((row) => row.id);
    // Six pages however many stores the database holds: one at a time spends the
    // caller's request budget on a full one, and every later test is refused.
    const size = Math.ceil(all.length / 6);
    const seen = [];
    let after = '';
    let last;
    do {
      last = (await operator.get(`/platform/stores?limit=${size}${after}`)).body;
      seen.push(...last.data.map((row) => row.id));
      after = `&after=${last.meta.pagination.endCursor}`;
    } while (last.meta.pagination.hasNextPage && seen.length < all.length);
    assert.deepEqual(seen.slice(0, all.length), all);

    const back = (await operator.get(`/platform/stores?limit=${size}&before=${last.meta.pagination.startCursor}`)).body;
    const start = seen.length - last.data.length;
    assert.deepEqual(back.data.map((row) => row.id), seen.slice(start - size, start));
    assert.equal(back.meta.pagination.hasNextPage, true);
  });

  check('each list says how many there are, on every page of it', async () => {
    const pagination = async (path) => (await operator.get(path)).body.meta.pagination;
    for (const [path, one] of [['stores', store.id], ['users', ownerEmail]]) {
      const all = await pagination(`/platform/${path}?limit=100`);
      assert.ok(all.totalCount > 1);
      const first = await pagination(`/platform/${path}?limit=1`);
      const second = await pagination(`/platform/${path}?limit=1&after=${first.endCursor}`);
      assert.deepEqual([first.totalCount, second.totalCount], [all.totalCount, all.totalCount]);
      assert.equal((await pagination(`/platform/${path}?limit=1&query=${one}`)).totalCount, 1);
    }
  });

  check('a wildcard is a character, and an unknown filter is refused', async () => {
    assert.deepEqual((await operator.get('/platform/stores?query=%25')).body.data, []);
    const refused = await operator.get('/platform/stores?query=plan:gold');
    assert.equal(refused.status, 422);
    assert.equal(refused.body.errors[0].reason, 'platform.refusal.unknownFilter');
    assert.equal((await operator.get('/platform/users?status=paused')).status, 422);
  });

  check('a person shows their stores and never a credential', async () => {
    const found = await operator.get(`/platform/users?query=${ownerEmail}`);
    const [person] = found.body.data;
    assert.equal(person.status, 'active');
    assert.equal(person.isOperator, false);
    assert.deepEqual(person.memberships.map((entry) => entry.storeId), [store.id]);
    assert.doesNotMatch(JSON.stringify(found.body), /password|secret|hash/i);
  });

  check('one store names its owner and who decided each module', async () => {
    assert.equal((await operator.get('/platform/stores/nope')).status, 404);
    await owner.post('/auth/switch-store', { storeId: store.id });
    const { data } = (await operator.get(`/platform/stores/${store.id}`)).body;
    assert.equal(data.owner.email, ownerEmail);
    assert.equal(data.plan, null);
    assert.ok(data.modules.length > 10);
    assert.ok(data.modules.every((entry) => ['platform', 'store', 'plan', 'default', 'undecided'].includes(entry.decidedBy)));
  });

  check('a module that is off names the level that turned it off', async () => {
    const id = 'gift-cards';
    const seen = async () => {
      const { data } = (await operator.get(`/platform/stores/${store.id}`)).body;
      const { available, decidedBy, reason } = data.modules.find((entry) => entry.moduleId === id);
      return { available, decidedBy, reason };
    };
    const platformSwitch = (enabled) =>
      operator.put(`/platform/module-states/${id}`, { enabled, reason: enabled ? undefined : 'Under repair.' });

    assert.equal((await owner.put(`/platform/store-modules/${id}`, { enabled: false })).status, 200);
    const off = await seen();
    assert.deepEqual([off.available, off.decidedBy], [false, 'store']);

    try {
      assert.equal((await platformSwitch(false)).status, 200);
      assert.deepEqual(await seen(), { available: false, decidedBy: 'platform', reason: 'Under repair.' });
    } finally {
      assert.equal((await platformSwitch(true)).status, 200);
    }
    assert.equal((await owner.put(`/platform/store-modules/${id}`, { enabled: true })).status, 200);
    assert.equal((await seen()).available, true);
  });
});

describe('suspending a store', () => {
  const setStore = (suspend, reason) => operator.post(`/platform/stores/${store.id}/suspension`, { suspend, reason });

  check('needs a reason, and an explicit direction', async () => {
    for (const reason of [undefined, '', '   ']) {
      const refused = await setStore(true, reason);
      assert.equal(refused.status, 422);
      assert.equal(refused.body.errors[0].reason, 'platform.refusal.reasonRequired');
    }
    assert.equal((await operator.post(`/platform/stores/${store.id}/suspension`, { reason: 'x' })).status, 422);
  });

  check('stops the admin API and the storefront on the next request, and back', async () => {
    // The seeded store has a theme; a new one renders "no theme" at its address.
    const shop = 'acme-us';
    const shopId = (await operator.get(`/platform/stores?query=${shop}`)).body.data[0].id;
    const merchant = await signIn('dev@acme.test');
    await merchant.post('/auth/switch-store', { storeId: shopId });
    const setShop = (suspend, reason) => operator.post(`/platform/stores/${shopId}/suspension`, { suspend, reason });

    assert.equal((await visit(shop)).status, 200);
    assert.equal((await visit(shop)).headers['x-cache'], 'hit', 'the page is cached, so the test means something');
    assert.equal((await merchant.get('/content/pages')).status, 200);

    try {
      const stopped = await setShop(true, 'Selling counterfeit goods.');
      assert.equal(stopped.status, 200, JSON.stringify(stopped.body));
      assert.equal(stopped.body.data.status, 'paused');
      assert.equal(stopped.body.data.history[0].reason, 'Selling counterfeit goods.');
      assert.equal(stopped.body.data.history[0].actorLabel, OPERATOR);

      for (const options of [{}, { path: '/robots.txt' }, { path: '/cart' }, { path: '/checkout/abc' }, { path: '/cart', method: 'POST' }]) {
        const page = await visit(shop, options);
        assert.equal(page.status, 503, JSON.stringify(options));
        assert.equal(page.headers['cache-control'], 'no-store');
        assert.ok(page.headers['retry-after']);
        assert.doesNotMatch(page.body, /counterfeit/, 'the reason is not for visitors');
      }
      assert.match((await visit(shop, { language: 'fr-CA' })).body, /Cette boutique est indisponible/);

      for (const path of ['/content/pages', '/platform/store-modules', '/auth/store-profile', '/platform/dashboard/home']) {
        const refused = await merchant.get(path);
        assert.equal(refused.status, 403, path);
        assert.equal(refused.body.errors[0].reason, 'access.denied.storeSuspended', path);
      }
      // Still signed in, still able to leave for another store.
      const session = (await merchant.get('/auth/session')).body.data;
      assert.equal(session.stores.find((entry) => entry.id === shopId).status, 'paused');
      const other = session.stores.find((entry) => entry.id !== shopId);
      assert.equal((await merchant.post('/auth/switch-store', { storeId: other.id })).status, 200);
      assert.equal((await merchant.get('/content/pages')).status, 200, 'one store, not the account');
      await merchant.post('/auth/switch-store', { storeId: shopId });

      assert.equal((await setShop(true, 'Again.')).status, 409);
    } finally {
      const restored = await setShop(false, 'Goods removed.');
      assert.equal(restored.body.data?.status, 'active');
    }
    assert.equal((await visit(shop)).status, 200);
    assert.equal((await merchant.get('/content/pages')).status, 200);
  });

  check('stops an app holding a token for that store', async () => {
    const asApp = (token, path) =>
      fetch(`${BASE}/${V}${path}`, { headers: { authorization: `Bearer ${token}` } }).then(read);
    const stamp = Date.now().toString(36);
    const redirectUri = 'https://tenancy.example/callback';

    const partner = (await owner.post('/partners', { name: 'Tenancy Partner', payoutCurrency: 'USD' })).body.data;
    const app = (await owner.post(`/partners/${partner.id}/apps`, {
      name: 'Tenancy app', handle: `tenancy-${stamp}`, appUrl: 'https://tenancy.example',
      redirectUris: [redirectUri], requestedScopes: ['read_products'], distribution: 'public',
    })).body.data;
    const published = await owner.patch(`/partners/${partner.id}/apps/${app.id}`, {
      status: 'published', version: app.version,
    });
    assert.equal(published.status, 200, JSON.stringify(published.body));
    const grant = (await owner.post('/oauth/authorize', {
      clientId: app.clientId, redirectUri, scopes: ['read_products'], tokenType: 'offline',
    })).body.data;
    const { access_token: token } = (await owner.post('/oauth/token', {
      client_id: app.clientId, client_secret: app.clientSecret,
      code: grant.code, redirect_uri: grant.redirectUri,
    })).body;

    assert.equal((await asApp(token, '/catalog/products')).status, 200);
    try {
      assert.equal((await setStore(true, 'Stopped.')).status, 200);
      // The session route asks for no permission, so only the token gate can refuse it.
      for (const path of ['/catalog/products', '/auth/session']) {
        const refused = await asApp(token, path);
        assert.equal(refused.status, 403, path);
        assert.equal(refused.body.errors[0].reason, 'access.denied.storeSuspended', path);
      }
    } finally {
      await setStore(false, 'Restored.');
    }
    assert.equal((await asApp(token, '/catalog/products')).status, 200);
  });

  check('a store’s owner can neither lift a suspension nor cause one', async () => {
    const statusNow = async () => (await operator.get(`/platform/stores/${store.id}`)).body.data.status;

    // While open, the owner's own save ignores a status somebody adds to it.
    const saved = await owner.patch('/auth/store-profile', { status: 'paused', contactPhone: '' });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(await statusNow(), 'active');

    assert.equal((await setStore(true, 'Stopped.')).status, 200);
    try {
      const attempts = [
        owner.patch('/auth/store-profile', { status: 'active' }),
        owner.post(`/platform/stores/${store.id}/suspension`, { suspend: false, reason: 'Mine.' }),
      ];
      for (const refused of await Promise.all(attempts)) assert.equal(refused.status, 403);
      // Leaving and coming back is allowed; it opens nothing.
      await owner.post('/auth/switch-store', { storeId: store.id });
      assert.equal((await owner.get('/content/pages')).status, 403);
      assert.equal(await statusNow(), 'paused');
    } finally {
      await setStore(false, 'Restored.');
    }
  });

  check('its uploaded files stop answering, and are still there afterwards', async () => {
    const uploaded = await owner.post('/files/files', {
      name: 'note.txt', mimeType: 'text/plain', contentBase64: Buffer.from('kept').toString('base64'),
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
    const path = new URL(uploaded.body.data.url, BASE).pathname;
    const fetchFile = () => fetch(`${BASE}${path}`);

    assert.equal((await fetchFile()).status, 200);
    try {
      await setStore(true, 'Stopped.');
      const stopped = await fetchFile();
      assert.equal(stopped.status, 503);
      assert.equal(stopped.headers.get('cache-control'), 'no-store');
      assert.doesNotMatch(await stopped.text(), /kept/);
    } finally {
      await setStore(false, 'Restored.');
    }
    assert.equal(await (await fetchFile()).text(), 'kept');
  });

  check('two operators at once make one decision and one record', async () => {
    const before = (await operator.get(`/platform/stores/${store.id}`)).body.data.history.length;
    const outcomes = await Promise.all([setStore(true, 'First.'), setStore(true, 'Second.')]);
    assert.deepEqual(outcomes.map((entry) => entry.status).sort(), [200, 409]);
    const history = (await setStore(false, 'Done.')).body.data.history;
    assert.equal(history.length - before, 2);
    assert.deepEqual(history.slice(0, 2).map((entry) => entry.action), ['store.reactivated', 'store.suspended']);
  });
});

describe('suspending a person', () => {
  const setUser = (id, suspend, reason = 'Account takeover.') =>
    operator.post(`/platform/users/${id}/suspension`, { suspend, reason });

  check('ends every session, blocks signing in, and is undone', async () => {
    const second = await signIn(ownerEmail);
    // Past the password but not finished: the flow must not complete.
    const { data } = await (await post('/auth/login', { email: ownerEmail })).json();

    const stopped = await setUser(ownerId, true);
    assert.equal(stopped.status, 200, JSON.stringify(stopped.body));
    assert.ok(stopped.body.data.sessionsRevoked >= 2);
    assert.equal((await owner.get('/auth/session')).body.data, null);
    assert.equal((await second.get('/auth/session')).body.data, null);
    assert.equal((await post('/auth/login', { rid: data.rid, email: ownerEmail, password: PASSWORD })).status, 401);
    assert.equal(await signIn(ownerEmail), null);

    const [row] = (await operator.get(`/platform/users?query=${ownerEmail}`)).body.data;
    assert.equal(row.status, 'suspended');
    assert.equal(row.suspendedReason, 'Account takeover.');

    assert.equal((await setUser(ownerId, false)).status, 200);
    assert.equal((await owner.get('/auth/session')).body.data, null, 'old sessions stay ended');
    assert.ok(await signIn(ownerEmail));
  });

  check('an operator cannot suspend themselves', async () => {
    const [self] = (await operator.get(`/platform/users?query=${OPERATOR}`)).body.data;
    assert.equal(self.isOperator, true);
    assert.equal(self.isYou, true);
    const refused = await setUser(self.id, true);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.errors[0].reason, 'platform.refusal.self');
    assert.ok((await operator.get('/auth/session')).body.data);
    const [after] = (await operator.get(`/platform/users?query=${OPERATOR}`)).body.data;
    assert.equal(after.status, 'active', 'and the refusal left nothing behind');
  });
});
