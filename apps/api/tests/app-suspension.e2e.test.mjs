/**
 * apps/api · tests/app-suspension.e2e.test.mjs
 * How far "suspended" reaches, against a running API.
 *
 * The unit tests pin the rules; these pin that the rules are WIRED. Every
 * defect this area produced was invisible to both a unit test and the build:
 * the suspension stopped an app's token on every store and nothing else, so
 * the app's WebAssembly function went on deciding whether merchants could
 * send a quote, and its build server went on shipping the next one. A green
 * run said "suspension works" the whole time.
 *
 * RUNS ONLY WHEN `API_TEST_URL` NAMES A STACK, with no default. This suite
 * WRITES — it registers a partner and apps, installs them, issues CI tokens
 * and deploys a WebAssembly module that refuses every quote. Defaulted to a
 * port, it found whichever API happened to be listening there, which on a
 * machine running several of them is somebody else's database and somebody
 * else's checkout. It did exactly that once, which is why the default is gone
 * (**B82-017**). The other writing suites in this folder now refuse the same
 * way.
 *
 * Skipped, not failed, when nothing answers. A developer running `pnpm test`
 * without a server should not be told their change broke something.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import { apiBaseUrl, skipNote } from './stack.mjs';
import { echoModule } from '../src/functions/tests/wasm-fixtures.mjs';

/** No default (**B82-017**). Blank is unset: a suite that writes will not guess. */
const BASE = apiBaseUrl();
const V = '2026-01';
const PASSWORD = 'a-perfectly-fine-passphrase';

let reachable = false;

before(async () => {
  if (BASE === null) {
    console.log(skipNote('running API', 'API_TEST_URL'));
    return;
  }
  try {
    reachable = (await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    reachable = false;
  }
  if (!reachable) console.log(`      (skipped — no API at ${BASE})`);
});

// --- the three ways to talk to this API --------------------------------------

const read = async (response) => {
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    return { status: response.status, body: text };
  }
};

const as = (headers) => ({
  get: (path) => fetch(`${BASE}/${V}${path}`, { headers }).then(read),
  del: (path) => fetch(`${BASE}/${V}${path}`, { method: 'DELETE', headers }).then(read),
  send: (method, path, body) =>
    fetch(`${BASE}/${V}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body ?? {}),
    }).then(read),
});

const session = (cookie) => as({ cookie });
const token = (bearer) => as({ authorization: `Bearer ${bearer}` });

async function signIn(email) {
  const lookup = await (
    await fetch(`${BASE}/${V}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    })
  ).json();

  const response = await fetch(`${BASE}/${V}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rid: lookup.data.rid, email, password: PASSWORD }),
  });

  const match = /df_session=([^;]*)/.exec(response.headers.get('set-cookie') ?? '');
  assert.ok(match, `${email} could not sign in`);
  return session(`df_session=${match[1]}`);
}

/** A merchant seat already pointed at one store. */
async function merchantAt(storeId) {
  const seat = await signIn('dev@acme.test');
  const switched = await seat.send('POST', '/auth/switch-store', { storeId });
  assert.equal(switched.status, 200, 'switch-store failed');
  return seat;
}

async function partnerFor(seat) {
  const existing = await seat.get('/partners');
  if (existing.body.data.length > 0) return existing.body.data[0].id;
  const created = await seat.send('POST', '/partners', { name: 'Pod Partner', payoutCurrency: 'USD' });
  assert.equal(created.status, 201, 'could not create a partner');
  return created.body.data.id;
}

/** Registers a published app asking for one unrestricted scope. */
async function publishedApp(seat, partnerId, name) {
  const handle = `${name}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const redirectUri = `https://${name}.example/callback`;
  const registered = await seat.send('POST', `/partners/${partnerId}/apps`, {
    name,
    handle,
    appUrl: `https://${name}.example`,
    redirectUris: [redirectUri],
    requestedScopes: ['read_products'],
    distribution: 'public',
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));

  const app = { ...registered.body.data, redirectUri };
  const published = await seat.send('PATCH', `/partners/${partnerId}/apps/${app.id}`, {
    status: 'published',
    version: app.version,
  });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  return app;
}

/** Walks consent and the code exchange, and hands back the app's access token. */
async function installOn(app, storeId) {
  const seat = await merchantAt(storeId);
  const granted = await seat.send('POST', '/oauth/authorize', {
    clientId: app.clientId,
    redirectUri: app.redirectUri,
    scopes: ['read_products'],
    tokenType: 'offline',
  });
  assert.equal(granted.status, 200, JSON.stringify(granted.body));

  const exchanged = await seat.send('POST', '/oauth/token', {
    client_id: app.clientId,
    client_secret: app.clientSecret,
    code: granted.body.data.code,
    redirect_uri: granted.body.data.redirectUri,
  });
  assert.equal(exchanged.status, 200, JSON.stringify(exchanged.body));
  return exchanged.body.access_token;
}

const suspend = (operator, appId, reason) =>
  operator.send('POST', `/platform/apps/${appId}/suspension`, { suspend: true, reason });

const unsuspend = (operator, appId) =>
  operator.send('POST', `/platform/apps/${appId}/suspension`, { suspend: false });

describe('a suspension, and how far it reaches', () => {
  test('stops the app in every store at once, and says why', async (t) => {
    if (!reachable) return t.skip();

    const seat = await merchantAt('seed-store-us');
    const partnerId = await partnerFor(seat);
    const app = await publishedApp(seat, partnerId, 'blastradius');
    // Two stores, because "across every store at once" is the claim. One store
    // proves a token can be stopped; it does not prove the other one was.
    const us = await installOn(app, 'seed-store-us');
    const india = await installOn(app, 'seed-store-in');

    assert.equal((await token(us).get('/catalog/products?limit=1')).status, 200);
    assert.equal((await token(india).get('/catalog/products?limit=1')).status, 200);

    const operator = await signIn('operator@deservefirst.test');
    const stopped = await suspend(operator, app.id, 'Exfiltrating the customer list.');
    assert.equal(stopped.status, 200, JSON.stringify(stopped.body));
    assert.equal(stopped.body.data.status, 'suspended');

    /**
     * Read BACK, not inferred from the 200.
     *
     * A write that answers 200 and changes no row is the exact shape this
     * repository keeps finding, and a suspension is the worst place to find
     * it: everything downstream reads the row on every call, so the row is
     * the only thing that matters. This is the operator's own list, which
     * reads the row rather than echoing the request.
     */
    const listed = await operator.get('/platform/apps');
    const onFile = listed.body.data.find((entry) => entry.id === app.id);
    assert.equal(onFile.status, 'suspended', 'the row was not written');
    assert.equal(onFile.suspendedReason, 'Exfiltrating the customer list.');

    for (const [where, bearer] of [['US', us], ['India', india]]) {
      const refused = await token(bearer).get('/catalog/products?limit=1');
      assert.equal(refused.status, 401, `${where} kept working`);
      // The reason travels. "Expired, revoked or uninstalled" when the truth is
      // a suspension costs the author a day and tells them nothing.
      assert.match(refused.body.errors[0].detail, /suspended: Exfiltrating the customer list\./);
    }

    // The merchants who installed it can read the same sentence, which is what
    // stops one support ticket per store.
    const installed = await seat.get('/apps/installations');
    const row = installed.body.data.find((entry) => entry.appId === app.id);
    assert.equal(row.appStatus, 'suspended');
    assert.match(row.suspendedReason, /Exfiltrating/);

    // Reversible without a reinstall: no token was revoked, only refused.
    assert.equal((await unsuspend(operator, app.id)).status, 200);
    assert.equal((await token(us).get('/catalog/products?limit=1')).status, 200);

    const released = await operator.get('/platform/apps');
    const back = released.body.data.find((entry) => entry.id === app.id);
    assert.notEqual(back.status, 'suspended');
    assert.equal(back.suspendedReason, null);
    /**
     * And it comes back as a DRAFT, not as what it was.
     *
     * Recorded here because it is wrong and cannot be fixed without a column:
     * `status` carries both "where this app is in its life" and "an operator
     * stopped it", so letting it go returns a published app to draft — live on
     * two stores, invisible to the next merchant who tries to install it, and
     * shown to the operator as if it had never shipped. Draft is the safe
     * fallback (publishing again re-runs the restricted-scope gate), so this
     * pins the behaviour rather than pretending it is right.
     */
    assert.equal(back.status, 'draft');
    assert.equal(back.installCount, 2);
  });

  test("stops the app's build server, with the reason", async (t) => {
    if (!reachable) return t.skip();

    const seat = await merchantAt('seed-store-us');
    const partnerId = await partnerFor(seat);
    const app = await publishedApp(seat, partnerId, 'ciserver');

    const issued = await seat.send('POST', `/partners/${partnerId}/apps/${app.id}/automation-tokens`, {
      name: 'GitHub Actions',
      capabilities: ['versions.write', 'functions.write'],
    });
    assert.equal(issued.status, 201, JSON.stringify(issued.body));
    const ci = token(issued.body.data.secret);

    const before = await ci.send('POST', `/partners/${partnerId}/apps/${app.id}/versions`, {
      name: 'v1',
      message: 'first',
    });
    assert.equal(before.status, 201, JSON.stringify(before.body));

    const operator = await signIn('operator@deservefirst.test');
    assert.equal((await suspend(operator, app.id, 'Shipping a function that blocks checkout.')).status, 200);

    // The one thing a stopped app must not be able to do is push the next
    // version. This worked for as long as `resolve` never read the app.
    const after = await ci.send('POST', `/partners/${partnerId}/apps/${app.id}/versions`, {
      name: 'v2',
      message: 'while suspended',
    });
    assert.equal(after.status, 401, JSON.stringify(after.body));
    assert.match(after.body.errors[0].detail, /suspended: Shipping a function that blocks checkout\./);
  });

  test('a token issued to push versions cannot deploy a function', async (t) => {
    if (!reachable) return t.skip();

    const seat = await merchantAt('seed-store-us');
    const partnerId = await partnerFor(seat);
    const app = await publishedApp(seat, partnerId, 'narrowci');

    const issued = await seat.send('POST', `/partners/${partnerId}/apps/${app.id}/automation-tokens`, {
      name: 'Versions only',
      capabilities: ['versions.write'],
    });
    assert.equal(issued.status, 201, JSON.stringify(issued.body));
    const ci = token(issued.body.data.secret);

    const allowed = await ci.send('POST', `/partners/${partnerId}/apps/${app.id}/versions`, {
      name: 'v1',
      message: 'what it was issued for',
    });
    assert.equal(allowed.status, 201, JSON.stringify(allowed.body));

    // The capability was stored, shown on the partner's screen and validated at
    // issue — and no route asked, so this deployed into every installed
    // merchant's request path.
    const refused = await ci.send('POST', `/partners/${partnerId}/apps/${app.id}/functions`, {
      point: 'orders.quote.validate',
      name: 'Not in this token',
      wasmBase64: Buffer.from(echoModule('{"allow":true}')).toString('base64'),
    });
    assert.equal(refused.status, 403, JSON.stringify(refused.body));
    assert.match(refused.body.errors[0].detail, /does not carry "functions\.write"/);
  });

  test("stops the app's function deciding a merchant's quote", async (t) => {
    if (!reachable) return t.skip();

    const seat = await merchantAt('seed-store-us');
    const partnerId = await partnerFor(seat);
    const app = await publishedApp(seat, partnerId, 'quoteblocker');
    await installOn(app, 'seed-store-us');

    const deployed = await seat.send('POST', `/partners/${partnerId}/apps/${app.id}/functions`, {
      point: 'orders.quote.validate',
      name: 'Always refuses',
      wasmBase64: Buffer.from(
        echoModule('{"allow":false,"reason":"The app says no."}'),
      ).toString('base64'),
    });
    assert.equal(deployed.status, 201, JSON.stringify(deployed.body));

    /** Walks one request as far as "ready to quote". */
    const quotableRequest = async () => {
      const created = await seat.send('POST', '/orders/requests', {
        contactEmail: 'buyer@example.test',
        contactName: 'Buyer',
        currency: 'USD',
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      let request = created.body.data;

      const withLine = await seat.send('POST', `/orders/requests/${request.id}/lines`, {
        productId: 'seed-seed-store-us-portland-rain-shell',
        title: 'Portland Rain Shell',
        quantity: 2,
        listPrice: { amount: '129.00', currency: 'USD' },
        version: request.version,
      });
      assert.equal(withLine.status, 200, JSON.stringify(withLine.body));
      request = withLine.body.data;

      const priced = await seat.send(
        'POST',
        `/orders/requests/${request.id}/lines/${request.lines[0].id}/quote`,
        { price: { amount: '119.00', currency: 'USD' }, version: request.version },
      );
      assert.equal(priced.status, 200, JSON.stringify(priced.body));
      request = priced.body.data;

      const submitted = await seat.send('POST', `/orders/requests/${request.id}/submit`, {
        version: request.version,
      });
      assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
      return submitted.body.data;
    };

    const blocked = await quotableRequest();
    const refused = await seat.send('POST', `/orders/requests/${blocked.id}/quote`, {
      version: blocked.version,
    });
    // The app's own words reach the merchant, which is the point of the seam.
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.errors[0].reason, 'request.quote.blockedByApp');

    const operator = await signIn('operator@deservefirst.test');
    assert.equal((await suspend(operator, app.id, 'Blocks every quote.')).status, 200);

    // Suspended, the app's bytes are not invoked at all — so the merchant is
    // not blocked by code the platform has just stopped trusting.
    const after = await quotableRequest();
    const allowed = await seat.send('POST', `/orders/requests/${after.id}/quote`, {
      version: after.version,
    });
    assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
    assert.equal(allowed.body.data.status, 'quoted');
  });
});
