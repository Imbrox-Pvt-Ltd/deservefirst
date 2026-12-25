/**
 * apps/api · tests/module-release.e2e.test.mjs
 * A module release, at every surface that has to respect one.
 *
 * The unit suite pins the rules; this pins that they are WIRED: the generic
 * reads, module controllers, navigation, app tokens, the developer dashboard, the
 * public site and the scheduler are seven separate ways to a module, and a
 * switch that reaches six of them is not a switch.
 *
 * IT STARTS AN API OF ITS OWN, on a free port and a schema nobody else uses.
 * A release is for the whole platform, so there is no module or store it could
 * confine itself to: on a shared stack, whichever suite was using what this one
 * had just turned off failed, and which one that was changed from run to run.
 *
 * Still runs only when `API_TEST_URL` names a stack, which is how somebody says
 * they want the live suites. The scheduler case waits for a real minute to
 * pass, so the suite takes a little over one.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';

let BASE = null;
let DATABASE = null;
let api = null;
const V = '2026-01';
const US = 'seed-store-us';
const IN = 'seed-store-in';

let operator;
let us;
let india;

const read = async (response) => {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
/** One operator asks for all of this in a minute, so it waits when told to. */
async function ask(path, init) {
  for (;;) {
    const response = await fetch(`${BASE}/${V}${path}`, init);
    if (response.status !== 429) return read(response);
    await response.text();
    await new Promise((done) => setTimeout(done, 1000 * Number(response.headers.get('retry-after') ?? 1)));
  }
}
const as = (headers) => ({
  get: (path) => ask(path, { headers }),
  send: (method, path, body) =>
    ask(path, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body ?? {}),
    }),
});

async function signIn(email, storeId) {
  const login = (body) => as({}).send('POST', '/auth/login', body);
  const { body } = await login({ email });
  const response = await fetch(`${BASE}/${V}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rid: body.data.rid, email, password: 'a-perfectly-fine-passphrase' }),
  });
  const cookie = /df_session=([^;]*)/.exec(response.headers.get('set-cookie') ?? '');
  assert.ok(cookie, `${email} could not sign in`);
  const seat = as({ cookie: `df_session=${cookie[1]}` });
  if (storeId) assert.equal((await seat.send('POST', '/auth/switch-store', { storeId })).status, 200);
  return seat;
}

const states = async () => (await operator.get('/platform/module-states')).body.data;
const release = (moduleId, releaseState, reason) =>
  operator.send('PUT', `/platform/module-states/${moduleId}`, { releaseState, reason });
const edit = (moduleId, add = [], remove = []) =>
  operator.send('PUT', `/platform/module-states/${moduleId}/stores`, { add, remove });
const ok = (response, status = 200) => {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body.data;
};

/** Everything public with empty lists, whatever a case or an earlier run left. */
async function reset() {
  for (let pass = 0; pass < 4; pass += 1) {
    const changed = (await states()).filter((entry) => entry.releaseState !== 'public');
    if (changed.length === 0) break;
    // Refused while something it needs is still off; the next pass gets it.
    for (const entry of changed) await release(entry.moduleId, 'public');
  }
  for (const entry of await states()) {
    if (entry.storeCount > 0) ok(await edit(entry.moduleId, [], [US, IN]));
  }
}

async function releaseTo(moduleId, ...stores) {
  ok(await edit(moduleId, stores));
  ok(await release(moduleId, 'selected'));
}

after(() => api?.stop());

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('running API', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_release');
  BASE = api.url;
  DATABASE = api.database;
  operator = await signIn('operator@deservefirst.test');
  us = await signIn('dev@acme.test', US);
  india = await signIn('dev@acme.test', IN);
});

const suite = (name, body) => describe(name, { skip: !OWN_API_WANTED }, body);

suite('a module release over HTTP', () => {
  beforeEach(reset);

  test('the list has the shape the operator screen is built on', async () => {
    const orders = (await states()).find((entry) => entry.moduleId === 'orders');
    assert.deepEqual(Object.keys(orders).sort(), [
      'decided', 'dependsOn', 'description', 'disabledReason', 'enabled', 'label', 'moduleId',
      'reason', 'releaseState', 'requiredBy', 'storeCount', 'switchable', 'version',
    ]);
    assert.deepEqual(orders.dependsOn, ['auth', 'catalog', 'customers']);
    const auth = (await states()).find((entry) => entry.moduleId === 'auth');
    assert.equal(auth.switchable, false);
    assert.match(auth.reason, /sign in/);
  });

  test('module controllers and generic reads: the listed store, and no other', async () => {
    await releaseTo('gift-cards', US);
    await releaseTo('discounts', US);
    for (const path of ['/discounts/discounts?limit=1', '/gift-cards/gift_cards?limit=1']) {
      const allowed = await us.get(path);
      const refused = await india.get(path);
      assert.notEqual(allowed.status, 403, `${path}: ${JSON.stringify(allowed.body)}`);
      assert.equal(refused.status, 403, path);
      assert.equal(refused.body.errors[0].reason, 'access.denied.moduleDisabledStore');
    }
  });

  test('off beats a store that turned it on, and the store cannot undo it', async () => {
    ok(await us.send('PUT', '/platform/store-modules/discounts', { enabled: true }));
    await releaseTo('discounts', US);
    ok(await release('discounts', 'off', 'Incident 12'));

    const refused = await us.get('/discounts/discounts?limit=1');
    assert.equal(refused.status, 403);
    assert.equal(refused.body.errors[0].reason, 'access.denied.moduleDisabledPlatform');
    const toggled = await us.send('PUT', '/platform/store-modules/discounts', { enabled: true });
    assert.equal(toggled.status, 422);
    assert.equal(toggled.body.errors[0].reason, 'module.release.offEverywhere');
  });

  test('an allow-list change is seen by the very next request, under load', async () => {
    await releaseTo('discounts', US);
    const statuses = async (seat) =>
      new Set((await Promise.all(Array.from({ length: 8 }, () => seat.get('/discounts/discounts?limit=1')))).map((r) => r.status));
    assert.deepEqual([...(await statuses(us))], [200]);
    assert.deepEqual([...(await statuses(india))], [403]);
    ok(await edit('discounts', [IN], [US]));
    assert.deepEqual([...(await statuses(us))], [403]);
    assert.deepEqual([...(await statuses(india))], [200]);
  });

  test('navigation, dashboard and webhook events drop the module for that store only', async () => {
    const mentions = async (seat, path) =>
      ok(await seat.get(path)).some((entry) => entry.moduleId === 'discounts');
    assert.equal(await mentions(india, '/platform/navigation?shell=store'), true);
    assert.equal(await mentions(india, '/platform/webhook-events'), true);
    await releaseTo('discounts', US);
    for (const path of ['/platform/navigation?shell=store', '/platform/webhook-events']) {
      assert.equal(await mentions(us, path), true, path);
      assert.equal(await mentions(india, path), false, path);
    }
  });

  test('the allow-list is searched and paged by cursor', async () => {
    ok(await edit('discounts', [US, IN]));
    const path = '/platform/module-states/discounts/stores';
    const first = await operator.get(`${path}?limit=1`);
    assert.equal(first.body.meta.pagination.hasNextPage, true);
    assert.deepEqual(Object.keys(first.body.data[0]).sort(), ['handle', 'name', 'organizationName', 'storeId']);
    assert.equal(first.body.data[0].organizationName, 'Acme Group');
    const second = await operator.get(
      `${path}?limit=1&after=${first.body.meta.pagination.endCursor}`,
    );
    assert.equal(second.body.meta.pagination.hasNextPage, false);
    assert.deepEqual([first, second].map((r) => r.body.data[0].storeId).sort(), [IN, US]);
    const found = ok(await operator.get(`${path}?query=acme-in`));
    assert.deepEqual(found.map((store) => store.storeId), [IN]);
  });

  test('refusals say which rule, and the older body still works', async () => {
    const reason = async (promise) => {
      const response = await promise;
      assert.equal(response.status, 422, JSON.stringify(response.body));
      return response.body.errors[0].reason;
    };
    assert.equal(await reason(release('discounts', 'off')), 'module.release.reasonRequired');
    assert.equal(await reason(release('discounts', 'sideways')), 'module.release.stateInvalid');
    assert.equal(await reason(release('auth', 'off', 'x')), 'module.release.notSwitchable');
    assert.equal(await reason(release('customers', 'off', 'x')), 'module.release.requiredBy');
    assert.equal(await reason(edit('discounts', ['no-such-store'])), 'module.release.unknownStores');

    const legacy = (body) => operator.send('PUT', '/platform/module-states/discounts', body);
    const row = (rows) => rows.find((entry) => entry.moduleId === 'discounts');
    const off = row(ok(await legacy({ enabled: false, reason: 'Old screen' })));
    assert.deepEqual([off.releaseState, off.enabled, off.disabledReason], ['off', false, 'Old screen']);
    assert.equal(row(ok(await legacy({ enabled: true }))).releaseState, 'public');
  });

  test('the file library cannot be taken from under content, at either level', async () => {
    const refused = async (promise, reason, params) => {
      const { status, body } = await promise;
      assert.equal(status, 422, JSON.stringify(body));
      assert.equal(body.errors[0].reason, reason);
      for (const [key, value] of Object.entries(params)) assert.equal(body.errors[0].params[key], value);
    };
    const toggle = (moduleId, enabled) => us.send('PUT', `/platform/store-modules/${moduleId}`, { enabled });
    await refused(release('files', 'off', 'x'), 'module.release.requiredBy', { dependents: 'content' });
    await refused(toggle('files', false), 'module.release.storeRequiredBy', { dependents: 'content' });

    try {
      for (const id of ['storefront', 'content', 'files']) ok(await toggle(id, false));
      await refused(toggle('content', true), 'module.release.storeRequires', { dependencies: 'files' });
      assert.equal((await india.get('/files/files?limit=1')).status, 200, 'the other store still has it');
    } finally {
      for (const id of ['files', 'content', 'storefront']) ok(await toggle(id, true));
    }
  });

  test('a store given only Apps can turn Apps off, and on again', async () => {
    for (const id of ['ads', 'billing', 'functions']) ok(await release(id, 'off', 'Not in this release'));
    await releaseTo('apps', US);
    const toggle = (enabled) => us.send('PUT', '/platform/store-modules/apps', { enabled });
    assert.equal(ok(await toggle(false)).available, false);
    assert.equal(ok(await toggle(true)).available, true);
    // The other way round: what it does have still refuses.
    for (const id of ['apps', 'functions']) ok(await release(id, 'public'));
    const refused = await toggle(false);
    assert.equal(refused.status, 422);
    assert.deepEqual(refused.body.errors[0].params, { module: 'apps', dependents: 'functions' });
  });

  test('the terminal list says when a module is for selected stores only', async () => {
    const line = () => {
      const out = execFileSync(process.execPath, [join(ROOT, 'tools/platform-cli/bin/platform.mjs'), 'module:states', `--url=${DATABASE}`], { encoding: 'utf8' });
      const lines = out.split('\n');
      return lines.slice(lines.findIndex((text) => / ads\b/.test(text))).slice(0, 2).join(' ');
    };
    assert.doesNotMatch(line(), /selected/);
    await releaseTo('ads', US);
    assert.match(line(), /For 1 selected store only; off for every other\./);
    ok(await edit('ads', [], [US]));
    assert.match(line(), /none is selected/);
  });

  test('how the install is built is for its operator', async () => {
    for (const path of ['modules', 'hooks', 'routes', 'permissions']) {
      assert.equal((await as({}).get(`/platform/${path}`)).status, 403, path);
      assert.equal((await us.get(`/platform/${path}`)).status, 403, path);
      const said = ok(await operator.get(`/platform/${path}`));
      assert.ok((said.declared ?? said).length > 0, path);
    }
    // A store reads its own settings, once somebody has signed in.
    assert.equal((await as({}).get('/platform/settings')).status, 401);
    assert.ok(ok(await us.get('/platform/settings')).length > 0);
    // Read before sign-in, and by whoever builds against the API.
    for (const path of ['/auth/methods', '/platform/openapi.json']) {
      assert.equal((await as({}).get(path)).status, 200, path);
    }
  });

  test('a store never reads why the operator turned a module off', async () => {
    const note = 'Customer X is suing us over this';
    ok(await release('ads', 'off', note));
    const answer = await us.get('/platform/store-modules');
    const ads = ok(answer).find((entry) => entry.moduleId === 'ads');
    assert.deepEqual([ads.available, ads.blockedBy], [false, 'platform']);
    assert.ok(!JSON.stringify(answer.body).includes(note));
    for (const path of ['/platform/module-access', '/platform/navigation?shell=store']) {
      assert.ok(!JSON.stringify((await us.get(path)).body).includes(note), path);
    }
    const onStorePage = ok(await operator.get(`/platform/stores/${US}`)).modules.find((entry) => entry.moduleId === 'ads');
    assert.equal(onStorePage.reason, note, 'the operator still does');
  });

  test('the terminal keeps the same rules, and a closed library gives up no image', async () => {
    const { setModuleState } = await import(join(ROOT, 'tools/platform-cli/src/module-state.mjs'));
    const files = { moduleId: 'files', enabled: false, url: DATABASE };
    await assert.rejects(setModuleState(ROOT, { ...files, reason: 'x' }), /required by content/);
    await assert.rejects(setModuleState(ROOT, { ...files, storeHandle: 'acme-us' }), /needed by content/);

    const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
    const pool = await createMysqlPool(DATABASE);
    const post = () => us.send('POST', '/content/blog_posts', { title: 'Pictured', image: { fileId: 'release-image' } });
    // Any switch makes the API read this store's rows again.
    const refresh = async () => ok(await us.send('PUT', '/platform/store-modules/discounts', { enabled: true }));
    const clean = async () => {
      await pool.query("DELETE FROM files WHERE id = 'release-image'");
      await pool.query("DELETE FROM store_module_states WHERE store_id = ? AND handle = 'files'", [US]);
    };
    try {
      await clean();
      await pool.query(
        `INSERT INTO files (id, store_id, name, mime_type, size_bytes, storage_key, status)
         VALUES ('release-image', ?, 'a.png', 'image/png', 1, 'a.png', 'ready')`,
        [US],
      );
      await refresh();
      assert.ok(ok(await post(), 201).image.url);
      // The state no switch can reach, written past all of them.
      await pool.query(
        `INSERT INTO store_module_states (id, store_id, handle, module_id, enabled, version)
         VALUES ('release-files-off', ?, 'files', 'files', 0, 1)`,
        [US],
      );
      await refresh();
      const refused = await post();
      assert.equal(refused.status, 422);
      assert.equal(refused.body.errors[0].reason, 'blogPost.image.unknown');
    } finally {
      await clean();
      await refresh();
      await pool.end();
    }
  });

  test('a merchant may not read or change a release', async () => {
    assert.equal((await us.get('/platform/module-states')).status, 403);
    assert.equal((await us.get('/platform/module-states/discounts/stores')).status, 403);
    const add = { add: [US] };
    assert.equal((await us.send('PUT', '/platform/module-states/discounts/stores', add)).status, 403);
  });

  test('apps: a token, billing and the developer dashboard all stop', async () => {
    const seat = us;
    const partners = ok(await seat.get('/partners'));
    const partnerId = partners[0]?.id
      ?? ok(await seat.send('POST', '/partners', { name: 'Release Partner', payoutCurrency: 'USD' }), 201).id;
    const handle = `release-${Date.now().toString(36)}`;
    const redirectUri = `https://${handle}.example/callback`;
    const app = ok(
      await seat.send('POST', `/partners/${partnerId}/apps`, {
        name: handle, handle, appUrl: `https://${handle}.example`, redirectUris: [redirectUri],
        requestedScopes: ['read_products'], distribution: 'public',
      }),
      201,
    );
    ok(await seat.send('PATCH', `/partners/${partnerId}/apps/${app.id}`, { status: 'published', version: app.version }));
    const granted = ok(
      await seat.send('POST', '/oauth/authorize', {
        clientId: app.clientId, redirectUri, scopes: ['read_products'], tokenType: 'offline',
      }),
    );
    const issued = await seat.send('POST', '/oauth/token', {
      client_id: app.clientId, client_secret: app.clientSecret, code: granted.code, redirect_uri: redirectUri,
    });
    const token = as({ authorization: `Bearer ${issued.body.access_token}` });
    assert.equal((await token.get('/catalog/products?limit=1')).status, 200);

    // Everything built on apps first, or the switch is refused.
    for (const id of ['ads', 'billing', 'functions']) ok(await release(id, 'off', 'Not in this release'));
    await releaseTo('apps', IN);
    assert.equal((await token.get('/catalog/products?limit=1')).status, 403, 'the app is not in this store');

    ok(await release('apps', 'off', 'Not in this release'));
    for (const [method, path, caller] of [
      ['GET', `/partners/${partnerId}/apps`, seat],
      ['GET', '/oauth/scopes', seat],
      ['POST', '/oauth/token', as({})],
      ['POST', '/billing/charges', token],
      ['GET', '/functions/points', seat],
    ]) {
      const response = method === 'GET' ? await caller.get(path) : await caller.send(method, path, {});
      assert.equal(response.status, 403, path);
      assert.equal(response.body.errors[0].reason, 'access.denied.moduleDisabledPlatform', path);
    }
    // The way back is never behind the door it opens.
    ok(await release('apps', 'public'));
  });

  test('a list prepared for a module nobody decided is not a decision', async () => {
    const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
    const pool = await createMysqlPool(DATABASE);
    try {
      await pool.query("DELETE FROM platform_module_states WHERE handle = 'ads'");
    } finally {
      await pool.end();
    }
    ok(await edit('ads', [US]));
    const onModuleScreen = (await states()).find((entry) => entry.moduleId === 'ads');
    assert.deepEqual([onModuleScreen.decided, onModuleScreen.storeCount], [false, 1]);
    const onStorePage = ok(await operator.get(`/platform/stores/${US}`)).modules.find((entry) => entry.moduleId === 'ads');
    assert.deepEqual(
      [onStorePage.available, onStorePage.decidedBy, onStorePage.reason],
      [false, 'undecided', null],
    );
  });

  test('a store page carries what adding or removing that store needs', async () => {
    const onPage = async (storeId, moduleId) =>
      ok(await operator.get(`/platform/stores/${storeId}`)).modules.find((entry) => entry.moduleId === moduleId);
    const facts = ({ releaseState, decided, version, switchable, listed, available }) =>
      ({ releaseState, decided, version, switchable, listed, available });
    const put = (body) => operator.send('PUT', '/platform/module-states/ads/stores', body);

    await releaseTo('ads', US);
    const before = await onPage(IN, 'ads');
    const { version } = before;
    assert.deepEqual(facts(before), {
      releaseState: 'selected', decided: true, version, switchable: true, listed: false, available: false,
    });
    assert.equal((await states()).find((entry) => entry.moduleId === 'ads').version, version);

    ok(await put({ add: [IN], expectedVersion: version }));
    const added = await onPage(IN, 'ads');
    assert.deepEqual([added.listed, added.available, added.version], [true, true, version + 1]);
    assert.equal((await put({ remove: [IN], expectedVersion: version })).status, 409, 'a page left open is refused');
    ok(await put({ remove: [IN], expectedVersion: added.version }));
    assert.equal((await onPage(IN, 'ads')).listed, false);
    assert.equal((await onPage(US, 'ads')).listed, true, 'the other store kept its place');
    assert.equal((await onPage(IN, 'auth')).switchable, false);
  });

  test('the partner area: every switch closes its screens, and says which module it was', async () => {
    const partnerId = ok(await us.get('/partners'))[0]?.id
      ?? ok(await us.send('POST', '/partners', { name: 'Release Partner', payoutCurrency: 'USD' }), 201).id;
    const at = (path) => us.get(`/partners/${partnerId}${path}`);
    const handle = `area${Date.now().toString(36)}`;
    ok(await us.send('POST', `/partners/${partnerId}/apps`, {
      name: handle, handle, appUrl: `https://${handle}.example`, redirectUris: [`https://${handle}.example/c`],
      requestedScopes: ['read_products'], distribution: 'public',
    }), 201);
    const found = async () => ok(await at(`/search?q=${handle}`)).hits.length;
    const access = async () => Object.fromEntries(ok(await at('/module-access')).map((entry) => [entry.id, entry]));

    assert.equal(await found(), 1);
    const open = await access();
    assert.deepEqual(open.distribution.routes, ['partner_leads', 'referral_history', 'themes', 'payouts'].map((s) => `/partners/:partnerId/${s}`));
    assert.ok(open.developer.routes.includes('/dashboard/:orgId/apps'));
    assert.ok(Object.values(open).every((entry) => entry.available && entry.reason === null));

    for (const id of ['developer', 'distribution']) ok(await release(id, 'off', 'Private words'));
    const refused = await at('/apps');
    assert.equal(refused.status, 403);
    assert.equal(refused.body.errors[0].reason, 'access.denied.moduleDisabledPlatform');
    assert.deepEqual(refused.body.errors[0].params, { module: 'developer' });
    assert.equal(await found(), 0, 'no hit for a screen that refuses');

    const closed = await access();
    for (const id of ['developer', 'distribution']) {
      assert.deepEqual(
        [closed[id].available, closed[id].reason],
        [false, { key: 'access.denied.moduleDisabledPlatform', params: { module: id } }],
      );
    }
    assert.equal(closed.apps.available, true);
    assert.ok(!JSON.stringify(closed).includes('Private words'));
    assert.equal((await at('/staff')).status, 200, 'the organisation itself still opens');
    assert.equal((await operator.get(`/partners/${partnerId}/module-access`)).status, 403, 'members only');
  });

  test('the public site answers 503 where the online store is off, and only there', async (t) => {
    const site = (handle) => fetch(`http://${handle}.localhost:${new URL(BASE).port}/`, {
      headers: { 'accept-language': 'fr' },
    });
    if ((await site('acme-us')).status !== 200) return t.skip('no storefront on this stack');
    await releaseTo('storefront', US);
    const closed = await site('acme-in');
    assert.equal(closed.status, 503);
    assert.equal(closed.headers.get('retry-after'), '3600');
    assert.match(await closed.text(), /indisponible pour le moment/);
    assert.equal((await site('acme-us')).status, 200);
    assert.equal((await india.get('/content/pages?limit=1')).status, 200, 'the admin still works');
    ok(await release('storefront', 'off', 'Incident'));
    assert.equal((await site('acme-us')).status, 503);
  });

  test('of many changes decided on one version, exactly one lands', async () => {
    const find = async (id) => (await states()).find((entry) => entry.moduleId === id);
    const put = (id, path, body) => operator.send('PUT', `/platform/module-states/${id}${path}`, body);
    // A burst this size, repeated, meets the session's rate limit before the lock.
    const breathe = () => new Promise((done) => setTimeout(done, 3_000));
    const race = async (id, expectedVersion) => {
      const latest = async () =>
        (await operator.get(`/platform/module-states/${id}/history?limit=2`)).body.data.map((row) => row.id);
      const [before] = await latest();
      const answers = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          i % 2
            ? put(id, '/stores', { add: [i % 4 === 1 ? US : IN], expectedVersion })
            : put(id, '', { releaseState: 'off', reason: `Race ${i}`, expectedVersion }),
        ),
      );
      const won = answers.filter((answer) => answer.status === 200);
      assert.equal(won.length, 1, answers.map((answer) => answer.status).join());
      for (const { status, body } of answers.filter((answer) => answer.status !== 200)) {
        // With what the API printed: the cause of a 500 is nowhere in its answer.
        assert.equal(status, 409, `${JSON.stringify(body)}\n${api.output()}`);
        assert.deepEqual([body.errors[0].code, body.errors[0].reason], ['conflict', 'module.release.conflict']);
      }
      const { data } = won[0].body;
      const version = Array.isArray(data) ? data.find((m) => m.moduleId === id).version : data.version;
      assert.equal(version, expectedVersion + 1);
      assert.equal((await find(id)).version, version);
      const [now, previous] = await latest();
      assert.notEqual(now, before);
      assert.equal(previous, before, 'the refused ones left no trace');
    };

    // Emptied each time, so adding a store is always a change and never a no-op.
    for (let round = 0; round < 3; round += 1) {
      await breathe();
      ok(await edit('ads', [], [US, IN]));
      await race('ads', (await find('ads')).version);
    }
    await breathe();

    // Without a version every change lands, and every one is counted.
    const from = (await find('ads')).version;
    const free = await Promise.all(
      Array.from({ length: 10 }, (_, i) => put('ads', '', { releaseState: 'off', reason: `Free ${i}` })),
    );
    assert.ok(free.every((answer) => answer.status === 200));
    assert.equal((await find('ads')).version, from + 10);
    assert.equal((await put('ads', '', { releaseState: 'public', expectedVersion: '3' })).status, 422);

    const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
    const pool = await createMysqlPool(DATABASE);
    try {
      for (let round = 0; round < 3; round += 1) {
        await breathe();
        // The lock's row too, as in a database where nobody has changed one yet.
        await pool.query("DELETE FROM platform_module_states WHERE handle IN ('ads', 'platform')");
        await pool.query("DELETE FROM platform_module_stores WHERE module_id = 'ads'");
        const never = await find('ads');
        assert.deepEqual([never.version, never.decided], [0, false]);
        await race('ads', 0);
      }
    } finally {
      await pool.end();
    }
  });

  test('a database no module was changed in yet: many first changes, and none is lost to a deadlock', async () => {
    // Without HTTP, whose rate limit allows too few rounds to meet one: this was
    // one answer of 500 in some three hundred bursts.
    const { MysqlExecutor, createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
    const { mysqlDialect } = await import('../dist/core/list-engine/dialect.js');
    const { ModuleStateService } = await import('../dist/core/platform-state/module-state.service.js');
    const pool = await createMysqlPool(DATABASE);
    const service = new ModuleStateService({
      executor: new MysqlExecutor({ pool }),
      dialect: mysqlDialect,
      cache: { invalidateTags: async () => {} },
      known: () => ['ads'],
      requires: () => [],
      initial: () => 'public',
    });
    try {
      for (let round = 0; round < 200; round += 1) {
        await pool.query("DELETE FROM platform_module_states WHERE handle IN ('ads', 'platform')");
        await pool.query("DELETE FROM platform_module_stores WHERE module_id = 'ads'");
        const change = { expectedVersion: 0 };
        const answers = await Promise.allSettled(
          Array.from({ length: 12 }, (_, i) =>
            i % 2
              ? service.changeReleasedStores('ads', { add: [i % 4 === 1 ? US : IN], remove: [] }, change)
              : service.setReleaseState('ads', 'off', { ...change, reason: `First ${i}` }),
          ),
        );
        const lost = answers.filter((answer) => answer.status === 'rejected').map(({ reason }) => reason);
        assert.equal(lost.length, 11, `round ${round}`);
        for (const error of lost) assert.equal(error.reason, 'module.release.conflict', String(error));
      }
    } finally {
      await pool.end();
    }
  });

  test('two changes at once never leave a module on without what it needs', async () => {
    // Content needs Files. One operator turns Files off as another turns Content
    // on: each is allowed alone, and only one of them may land.
    ok(await release('storefront', 'off', 'Race'));
    for (let round = 0; round < 12; round += 1) {
      ok(await release('content', 'off', 'Race'));
      ok(await release('files', 'public'));
      const answers = await Promise.all([release('files', 'off', 'Race'), release('content', 'public')]);
      assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 422], `round ${round}`);
      const now = Object.fromEntries((await states()).map((entry) => [entry.moduleId, entry.releaseState]));
      assert.ok(now.content === 'off' || now.files === 'public', `round ${round}: content without files`);
      await new Promise((done) => setTimeout(done, 200));
    }
  });

  test('history: newest first, by name, in pages', async () => {
    ok(await edit('discounts', [US, IN]));
    ok(await release('discounts', 'off', 'Incident 31'));
    const path = '/platform/module-states/discounts/history?limit=1';
    const first = await operator.get(path);
    const { id, at, ...off } = first.body.data[0];
    assert.ok(id && Math.abs(Date.now() - Date.parse(at)) < 60_000, at);
    assert.deepEqual(off, {
      actorName: 'Platform Operator', action: 'state', from: 'public', to: 'off',
      reason: 'Incident 31', storesAdded: 0, storesRemoved: 0,
    });
    const next = await operator.get(`${path}&after=${first.body.meta.pagination.endCursor}`);
    const stores = next.body.data[0];
    assert.deepEqual(
      [stores.action, stores.from, stores.to, stores.storesAdded, stores.storesRemoved],
      ['stores', null, null, 2, 0],
    );
    assert.equal((await us.get(path)).status, 403);
  });

  test('jobs: a scheduled page publishes only where content is released', { timeout: 120_000 }, async () => {
    const page = async (seat) => {
      const { id, version } = ok(await seat.send('POST', '/content/pages', {
        title: `Release ${Date.now()}`, body: '<p>Scheduled.</p>',
      }), 201);
      ok(await seat.send('POST', `/content/pages/${id}/schedule`, {
        version, scheduledAt: new Date(Date.now() + 1500).toISOString(),
      }));
      return id;
    };
    const status = async (seat, id) => ok(await seat.get(`/content/pages/${id}`)).status;
    const here = await page(us);
    const there = await page(india);
    ok(await release('storefront', 'off', 'x'));
    await releaseTo('content', US);

    const deadline = Date.now() + 90_000;
    while ((await status(us, here)) !== 'published') {
      assert.ok(Date.now() < deadline, 'the released store never published');
      await new Promise((r) => setTimeout(r, 2000));
    }
    // One run handles every due store, so India's turn has come and gone.
    await new Promise((r) => setTimeout(r, 1000));
    ok(await release('content', 'public'));
    assert.equal(await status(india, there), 'draft');
  });
});
