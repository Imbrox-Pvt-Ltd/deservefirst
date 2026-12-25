/**
 * apps/api · tests/auth-journey.e2e.test.mjs
 * The whole way in, against a running API.
 *
 * These exist because every defect this area has produced was invisible to a
 * unit test and to the build: a login that could not complete, a store nobody
 * could create, a screen with no colours. They exercise the HTTP surface the
 * browser actually uses, in the order a person uses it.
 *
 * SKIPPED, not failed, when `API_TEST_URL` does not name a reachable API. A
 * developer running `pnpm test` without a server should not be told their change
 * broke something — and should not have their writes land in somebody else's
 * stack either, which is why there is no default port (**B82-017**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { before, describe, test } from 'node:test';

import { apiBaseUrl, skipNote } from './stack.mjs';

/**
 * No default (**B82-017**).
 *
 * This was `?? 'http://127.0.0.1:5100'`, and this suite signs up users, creates
 * stores and issues sessions — so `pnpm test` in any worktree wrote all of that
 * into whatever answered on 5100, which was another developer's stack twice in
 * one afternoon. `API_TEST_URL` names a stack or the suite skips.
 */
const BASE = apiBaseUrl();
const V = '2026-01';

let reachable = false;

before(async () => {
  if (BASE === null) {
    console.log(skipNote('running API', 'API_TEST_URL'));
    return;
  }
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

  test("a new account cannot open its first store in somebody else's organisation", async (t) => {
    if (!reachable) return t.skip();

    const { data: flow } = await (await post('/auth/login', { email: fresh() })).json();
    const cookie = sessionFrom(
      await post('/auth/login', { rid: flow.rid, newPassword: 'a-perfectly-fine-passphrase' }),
    );
    const handle = `guest-${Math.random().toString(36).slice(2, 8)}`;
    const store = await (
      await post('/stores', { name: 'Guest Store', handle, organizationId: 'seed-org' }, cookie)
    ).json();
    assert.deepEqual(store.errors, [], JSON.stringify(store.errors));

    const switched = await post('/auth/switch-store', { storeId: store.data.id }, cookie);
    assert.equal(switched.status, 200);
    const organization = await (await get('/auth/organization', cookie)).json();
    assert.notEqual(organization.data.id, 'seed-org');
    assert.equal(organization.data.name, 'Guest Store', 'the store brings its own organisation');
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
  /** The newest letters, once one of this kind to this address is among them: it follows the answer. */
  const letterTo = async (email, kind) => {
    for (let tries = 0; ; tries++) {
      const mail = await (await get('/dev/mail?limit=5')).json();
      const there = mail.data?.messages.some((message) => message.to.includes(email) && message.metadata.kind === kind);
      if (there || mail.errors?.length || tries === 40) return mail;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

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

  test('sign-up and reset refuse the same passwords, and say why', async (t) => {
    if (!reachable) return t.skip();
    const refused = [['elevenchars', 'tooShort'], ['password1234', 'common']];

    const email = fresh();
    const { data: flow } = await (await post('/auth/login', { email })).json();
    for (const [password, why] of refused) {
      const { errors } = await (await post('/auth/login', { rid: flow.rid, newPassword: password })).json();
      assert.equal(errors[0]?.reason, `password.error.${why}`, `sign-up with ${password}`);
    }
    const created = await (
      await post('/auth/login', { rid: flow.rid, newPassword: 'a-perfectly-fine-passphrase' })
    ).json();
    assert.deepEqual(created.errors, [], 'the same sign-up can still be finished');

    await post('/auth/forgot-password', { email });
    const mail = await letterTo(email, 'password-reset');
    if (mail.errors?.length) return t.skip('mailbox unavailable');
    const link = mail.data.messages.find(
      (message) => message.to.includes(email) && message.metadata.kind === 'password-reset',
    ).links[0];
    const token = new URL(link).searchParams.get('token');
    for (const [password, why] of refused) {
      const { errors } = await (await post('/auth/reset-password', { token, password })).json();
      assert.equal(errors[0]?.reason, `password.error.${why}`, `reset with ${password}`);
    }
    const reset = await (await post('/auth/reset-password', { token, password: 'a-second-fine-passphrase' })).json();
    assert.deepEqual(reset.errors, [], 'a refused password does not spend the link');
  });

  test('a reset link works once and then does not', async (t) => {
    if (!reachable) return t.skip();

    const email = fresh();
    const { data: flow } = await (await post('/auth/login', { email })).json();
    await post('/auth/login', { rid: flow.rid, newPassword: 'a-perfectly-fine-passphrase' });

    await post('/auth/forgot-password', { email });
    const mail = await letterTo(email, 'password-reset');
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

/**
 * Two-step is imported from the build rather than reimplemented here. A test
 * that computes its own TOTP is a test of the test's arithmetic; this way a
 * change to the algorithm breaks the assertion, which is the point.
 */
const { generateTotp } = createRequire(import.meta.url)('../dist/auth/domain/mfa.js');

/** A fresh account, signed in, with its session cookie. */
const newAccountSession = async (password = 'a-perfectly-fine-passphrase') => {
  const email = fresh();
  const { data: flow } = await (await post('/auth/login', { email })).json();
  const signup = await post('/auth/login', { rid: flow.rid, newPassword: password });
  return { email, password, cookie: sessionFrom(signup) };
};

describe('two-step authentication', () => {
  test('enrolling then signing in asks for a code, and the right code completes', async (t) => {
    if (!reachable) return t.skip();

    const account = await newAccountSession();
    const begin = await (await post('/auth/mfa/begin', {}, account.cookie)).json();
    assert.deepEqual(begin.errors, [], JSON.stringify(begin.errors));
    assert.ok(begin.data.secret, 'the secret must be readable for anyone who cannot scan a QR');
    assert.match(begin.data.otpauthUrl, /^otpauth:\/\/totp\//);

    const confirm = await (
      await post('/auth/mfa/confirm', { code: generateTotp(begin.data.secret) }, account.cookie)
    ).json();
    assert.deepEqual(confirm.errors, [], JSON.stringify(confirm.errors));
    assert.ok(confirm.data.recoveryCodes?.length, 'confirming must hand back recovery codes');

    // Now the whole point: signing in stops short of a session.
    const login = await post('/auth/login', {
      email: account.email,
      password: account.password,
    });
    const body = await login.json();
    assert.equal(body.data.step, 'mfa', 'an enrolled account must be asked for a code');
    assert.equal(sessionFrom(login), null, 'no session may be issued before the second step');

    const second = await post('/auth/login', {
      rid: body.data.rid,
      // The next one: the code that turned two-step on has been used.
      code: generateTotp(begin.data.secret, Date.now() + 30_000),
    });
    const done = await second.json();
    assert.deepEqual(done.errors, [], JSON.stringify(done.errors));
    assert.notEqual(done.data.step, 'mfa');
    assert.ok(sessionFrom(second), 'the second step must issue the session');
  });

  test('a wrong code does not advance and does not issue a session', async (t) => {
    if (!reachable) return t.skip();

    const account = await newAccountSession();
    const begin = await (await post('/auth/mfa/begin', {}, account.cookie)).json();
    await post('/auth/mfa/confirm', { code: generateTotp(begin.data.secret) }, account.cookie);

    const { data: flow } = await (
      await post('/auth/login', { email: account.email, password: account.password })
    ).json();
    const wrong = await post('/auth/login', { rid: flow.rid, code: '000000' });
    const body = await wrong.json();

    assert.equal(body.errors.length, 1, JSON.stringify(body));
    assert.equal(sessionFrom(wrong), null);
  });

  test('a recovery code works once and is then spent', async (t) => {
    if (!reachable) return t.skip();

    const account = await newAccountSession();
    const begin = await (await post('/auth/mfa/begin', {}, account.cookie)).json();
    const confirm = await (
      await post('/auth/mfa/confirm', { code: generateTotp(begin.data.secret) }, account.cookie)
    ).json();
    const [recovery] = confirm.data.recoveryCodes;

    const attempt = async () => {
      const { data: flow } = await (
        await post('/auth/login', { email: account.email, password: account.password })
      ).json();
      // The same field as a TOTP code, flagged. Sending a `recoveryCode` field
      // instead falls through to store-select and fails confusingly — which is
      // how this test found out it had invented the contract.
      return post('/auth/login', { rid: flow.rid, code: recovery, useRecoveryCode: true });
    };

    const first = await attempt();
    assert.deepEqual((await first.clone().json()).errors, []);
    assert.ok(sessionFrom(first), 'a recovery code must be a way in');

    // A code that keeps working is a password that was printed on paper.
    const second = await attempt();
    assert.equal((await second.json()).errors.length, 1, 'a spent recovery code must be refused');
    assert.equal(sessionFrom(second), null);
  });

  test('turning two-step off needs the password and a code', async (t) => {
    if (!reachable) return t.skip();

    const account = await newAccountSession();
    const begin = await (await post('/auth/mfa/begin', {}, account.cookie)).json();
    const { data: { recoveryCodes: [code] } } = await (
      await post('/auth/mfa/confirm', { code: generateTotp(begin.data.secret) }, account.cookie)
    ).json();

    /**
     * Somebody holding an unlocked phone has a code, and somebody who read the
     * password over a shoulder has that. Neither switches the protection off.
     */
    for (const [half, reason] of [
      [{ password: 'definitely-not-it', code, useRecoveryCode: true }, 'security.error.password'],
      [{ password: account.password }, 'state.code.rejected'],
      [{ password: account.password, code: '000000' }, 'state.code.rejected'],
    ]) {
      const refused = await (await post('/auth/mfa/disable', half, account.cookie)).json();
      assert.deepEqual(refused.errors.map((error) => error.reason), [reason]);
    }

    const allowed = await (
      await post('/auth/mfa/disable', { password: account.password, code, useRecoveryCode: true }, account.cookie)
    ).json();
    assert.deepEqual(allowed.errors, [], JSON.stringify(allowed.errors));

    // And the next sign-in goes straight through.
    const { data } = await (
      await post('/auth/login', { email: account.email, password: account.password })
    ).json();
    assert.notEqual(data.step, 'mfa');
  });
});

describe("a new owner's permissions", () => {
  test('the owner of a brand new store can read what modules declared', async (t) => {
    if (!reachable) return t.skip();

    /**
     * The regression: store creation made a membership but no ROLE, so the nav
     * rendered empty and every list refused. Then the deeper one — the owner
     * role was built from CORE permissions only, so `catalog.read`, declared by
     * the catalog module, reached no role at all. Reading a module-owned
     * collection is the assertion that covers both: pages, which the content
     * module owns and every install has, and products wherever they are on.
     */
    const account = await newAccountSession();
    const handle = `owner-${Math.random().toString(36).slice(2, 8)}`;
    const store = await (
      await post('/stores', { name: 'Owner Store', handle, type: 'live' }, account.cookie)
    ).json();
    assert.deepEqual(store.errors, [], JSON.stringify(store.errors));

    // Scoping mutates the session server-side; the cookie is unchanged.
    const scoped = await (
      await post('/auth/switch-store', { storeId: store.data.id }, account.cookie)
    ).json();
    assert.deepEqual(scoped.errors, [], JSON.stringify(scoped.errors));

    const read = async (path) => {
      const answer = await get(path, account.cookie);
      return { status: answer.status, errors: (await answer.json()).errors ?? [] };
    };
    assert.deepEqual(await read('/content/pages?limit=1'), { status: 200, errors: [] }, 'the owner must be able to read pages');

    const products = await read('/catalog/products?limit=1');
    if (products.errors[0]?.reason === 'access.denied.moduleDisabledPlatform') {
      // The operator's switch, not the owner's role: the first release has no products.
      t.diagnostic('products were not read: the catalog module is switched off on this install');
      return;
    }
    assert.deepEqual(products, { status: 200, errors: [] }, 'the owner must be able to read products');
  });
});
