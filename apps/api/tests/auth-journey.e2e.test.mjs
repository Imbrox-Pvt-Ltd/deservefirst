/**
 * apps/api · tests/auth-journey.e2e.test.mjs
 * The whole way in, against a running API.
 *
 * These exist because every defect this area has produced was invisible to a
 * unit test and to the build: a login that could not complete, a store nobody
 * could create, a screen with no colours. They exercise the HTTP surface the
 * browser actually uses, in the order a person uses it.
 *
 * SKIPPED, not failed, when the API is not up. A developer running `pnpm test`
 * without a server should not be told their change broke something.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

const BASE = process.env.API_TEST_URL ?? 'http://127.0.0.1:5100';
const V = '2026-01';

let reachable = false;

before(async () => {
  try {
    const response = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(2000) });
    reachable = response.ok;
  } catch {
    reachable = false;
  }
  if (!reachable) {
    console.log(`      (skipped — no API at ${BASE})`);
  }
});

const post = (path, body, cookie) =>
  fetch(`${BASE}/${V}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body ?? {}),
  });

const get = (path, cookie) =>
  fetch(`${BASE}/${V}${path}`, { headers: cookie ? { cookie } : {} });

const sessionFrom = (response) => {
  const header = response.headers.get('set-cookie') ?? '';
  const match = /df_session=([^;]*)/.exec(header);
  return match ? `df_session=${match[1]}` : null;
};

const fresh = () => `journey-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

describe('the way in', () => {
  test('a new address is offered signup; a known one is asked for a password', async (t) => {
    if (!reachable) return t.skip();

    const unknown = await (await post('/auth/login', { email: fresh() })).json();
    assert.equal(unknown.data.step, 'signup');

    const known = await (await post('/auth/login', { email: 'dev@acme.test' })).json();
    assert.equal(known.data.step, 'password');
  });

  test('lookup then password completes — the leg that shipped broken', async (t) => {
    if (!reachable) return t.skip();

    const { data: flow } = await (await post('/auth/login', { email: 'dev@acme.test' })).json();
    const response = await post('/auth/login', {
      rid: flow.rid,
      email: 'dev@acme.test',
      password: 'a-perfectly-fine-passphrase',
    });
    const body = await response.json();

    assert.deepEqual(body.errors, [], JSON.stringify(body.errors));
    assert.equal(body.data.step, 'store-select');
    assert.ok(sessionFrom(response), 'a completed login must issue a session');
  });

  test('signing up creates an account that can then sign in', async (t) => {
    if (!reachable) return t.skip();
    const email = fresh();

    const { data: flow } = await (await post('/auth/login', { email })).json();
    assert.equal(flow.step, 'signup');

    const created = await (
      await post('/auth/login', { rid: flow.rid, newPassword: 'a-perfectly-fine-passphrase' })
    ).json();
    assert.deepEqual(created.errors, []);

    const again = await (
      await post('/auth/login', { email, password: 'a-perfectly-fine-passphrase' })
    ).json();
    assert.deepEqual(again.errors, []);
  });

  test('a brand new account can create its first store', async (t) => {
    if (!reachable) return t.skip();

    /**
     * The regression this pins: `stores.create` is store-scoped, so asserting
     * it demanded a store context somebody with no stores can never have. A new
     * account could not create a store, could not get a context, could not
     * create a store. Every seeded account already had one.
     */
    const email = fresh();
    const { data: flow } = await (await post('/auth/login', { email })).json();
    const signup = await post('/auth/login', {
      rid: flow.rid,
      newPassword: 'a-perfectly-fine-passphrase',
    });
    const cookie = sessionFrom(signup);
    assert.ok(cookie, 'signup must issue a session');

    const handle = `journey-${Math.random().toString(36).slice(2, 8)}`;
    const store = await (
      await post('/stores', { name: 'Journey Store', handle, type: 'live' }, cookie)
    ).json();

    assert.deepEqual(store.errors, [], JSON.stringify(store.errors));
    assert.equal(store.data.handle, handle);
  });

  test('a wrong password is refused without saying which field was wrong', async (t) => {
    if (!reachable) return t.skip();

    const body = await (
      await post('/auth/login', { email: 'dev@acme.test', password: 'definitely-not-it' })
    ).json();

    assert.equal(body.errors.length, 1);
    // Naming the field would turn this into an account-existence oracle.
    assert.match(body.errors[0].detail, /email or password/i);
  });
});

describe('email, reset and the developer mailbox', () => {
  test('forgot-password answers identically for known and unknown addresses', async (t) => {
    if (!reachable) return t.skip();

    const known = await (await post('/auth/forgot-password', { email: 'dev@acme.test' })).json();
    const unknown = await (await post('/auth/forgot-password', { email: fresh() })).json();

    // Byte-identical apart from the request id: this endpoint is reachable with
    // no session and no flow, so any difference is a plain enumeration oracle.
    assert.deepEqual(known.data, unknown.data);
    assert.deepEqual(known.errors, []);
    assert.deepEqual(unknown.errors, []);
  });

  test('an invalid address is refused with a sentence, not a rule fragment', async (t) => {
    if (!reachable) return t.skip();

    const body = await (await post('/auth/login', { email: 'someone@nowhere' })).json();
    assert.equal(body.errors.length, 1);
    // "email: is not a valid address" reached a screen once.
    assert.ok(!body.errors[0].detail.startsWith('email:'), body.errors[0].detail);
    assert.match(body.errors[0].detail, /valid email address/i);
    assert.equal(body.errors[0].pointer, 'email');
  });

  test('signing up sends a confirmation, and the mailbox can read it', async (t) => {
    if (!reachable) return t.skip();

    const email = fresh();
    const { data: flow } = await (await post('/auth/login', { email })).json();
    await post('/auth/login', { rid: flow.rid, newPassword: 'a-perfectly-fine-passphrase' });

    const mail = await (await get('/dev/mail?limit=5')).json();
    if (mail.errors?.length) return t.skip('mailbox unavailable — a real transport is configured');

    const sent = mail.data.messages.find((message) => message.to.includes(email));
    assert.ok(sent, 'signup must send a confirmation');
    assert.equal(sent.metadata.kind, 'email-verification');
    // The link must be usable from an email client, so absolute.
    assert.ok(sent.links[0]?.startsWith('http'), 'the confirmation must carry an absolute link');
  });

  test('a reset link works once and then does not', async (t) => {
    if (!reachable) return t.skip();

    const email = fresh();
    const { data: flow } = await (await post('/auth/login', { email })).json();
    await post('/auth/login', { rid: flow.rid, newPassword: 'a-perfectly-fine-passphrase' });

    await post('/auth/forgot-password', { email });
    const mail = await (await get('/dev/mail?limit=5')).json();
    if (mail.errors?.length) return t.skip('mailbox unavailable');

    const reset = mail.data.messages.find(
      (message) => message.to.includes(email) && message.metadata.kind === 'password-reset',
    );
    assert.ok(reset, 'a reset must be sent for a known address');
    const token = new URL(reset.links[0]).searchParams.get('token');

    const first = await (
      await post('/auth/reset-password', { token, password: 'a-second-fine-passphrase' })
    ).json();
    assert.deepEqual(first.errors, []);

    const second = await (
      await post('/auth/reset-password', { token, password: 'a-third-fine-passphrase' })
    ).json();
    assert.equal(second.errors.length, 1, 'a spent token must be refused');

    // And the new password is the one that works.
    const signIn = await (
      await post('/auth/login', { email, password: 'a-second-fine-passphrase' })
    ).json();
    assert.deepEqual(signIn.errors, []);
  });
});

describe('sign-in methods', () => {
  test('the login and signup surfaces offer different sets', async (t) => {
    if (!reachable) return t.skip();

    const login = await (await get('/auth/methods?surface=login&intent=store')).json();
    const signup = await (await get('/auth/methods?surface=signup&intent=store')).json();

    const ids = (body) => body.data.methods.map((method) => method.id);
    // The reason the registry exists rather than a hardcoded list.
    assert.notDeepEqual(ids(login), ids(signup));
    assert.equal(ids(login)[0], 'password', 'password sorts first — it always works');
    assert.equal(ids(signup)[0], 'password');
  });

  test('only password is available; the rest say why not', async (t) => {
    if (!reachable) return t.skip();

    const { data } = await (await get('/auth/methods?surface=login&intent=store')).json();
    for (const method of data.methods) {
      if (method.id === 'password') {
        assert.equal(method.available, true);
      } else {
        assert.equal(method.available, false, method.id);
        assert.ok(method.unavailableReason, `${method.id} must say why it is unavailable`);
      }
    }
  });
});
