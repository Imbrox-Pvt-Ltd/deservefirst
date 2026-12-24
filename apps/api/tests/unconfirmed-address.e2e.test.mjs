/**
 * apps/api · tests/unconfirmed-address.e2e.test.mjs
 * Somebody signs up with another person's address and never confirms it.
 *
 * What they set (a password, a session, two-step codes, a sign-in left half
 * way) must be worth nothing once the owner of the mailbox arrives, whichever
 * mailed link they arrive by. Over HTTP, because each way in is a different
 * endpoint and any one of them left open is enough.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { generateTotp } from '../dist/auth/domain/mfa.js';
import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { PASSWORD as THEIRS, people } from './people.mjs';
import { skipNote } from './stack.mjs';

const US = 'seed-store-us';
const OURS = 'the-real-owner-chose-this';

let api;
let pool;
let owner;
let crowd;

const letterTo = async (email, path) => {
  const { data } = await owner('GET', '/dev/mail?limit=100');
  const letter = data.messages.find((entry) => {
    const text = JSON.stringify(entry);
    return text.includes(email) && text.includes(`${path}?token=`);
  });
  assert.ok(letter, `no ${path} letter to ${email}`);
  return /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(letter))[1];
};

const post = (path, body, cookie = null) => crowd.ask(cookie, 'POST', path, body);

/** Everything a stranger can leave behind on an address that is not theirs. */
const squat = async (name) => {
  const email = crowd.address(name);
  const session = await crowd.signUp(name);
  const { data: me } = await session('GET', '/auth/me');
  assert.equal(me.emailVerified, false);

  const made = await session('POST', '/stores', { name: `${name} shop`, handle: email.split('@')[0], type: 'live' });
  assert.equal(made.status, 201, JSON.stringify(made));

  const { data: setup } = await session('POST', '/auth/mfa/begin');
  const enrolled = await session('POST', '/auth/mfa/confirm', { code: generateTotp(setup.secret) });
  assert.equal(enrolled.status, 200, JSON.stringify(enrolled));

  // Right password, code not given yet: finished later, if it still can be.
  const { data: parked } = await post('/auth/login', { email, password: THEIRS });
  assert.equal(parked.step, 'mfa');

  return {
    email, session, userId: me.id, rid: parked.rid, secret: setup.secret,
    codes: enrolled.data.recoveryCodes ?? enrolled.data.codes,
  };
};

const invite = async (email, as = owner, storeIds = [US]) => {
  const { data } = await as('GET', '/auth/organization/users');
  const roleId = data.roles.find((role) => role.preset === 'content-editor').id;
  const sent = await as('POST', '/auth/organization/invitations', { email, roleId, storeIds });
  assert.equal(sent.status, 201, JSON.stringify(sent));
  return letterTo(email, '/invitation');
};

const join = (token, over = {}) =>
  post('/auth/invitations/accept', { token, password: OURS, firstName: 'Real', lastName: 'Owner', ...over });

/** None of the ways in that were set before opens anything now. */
const assertShutOut = async (stranger) => {
  assert.equal((await stranger.session('GET', '/auth/session')).data, null, 'the session they had');
  assert.equal((await post('/auth/login', { email: stranger.email, password: THEIRS })).status, 401, 'the password');
  const byCode = await post('/auth/login', { rid: stranger.rid, code: generateTotp(stranger.secret) });
  assert.equal(byCode.cookie, undefined, `a sign-in left half way, by code: ${JSON.stringify(byCode)}`);
  const byRecovery = await post('/auth/login', {
    rid: stranger.rid, code: stranger.codes[0], useRecoveryCode: true,
  });
  assert.equal(byRecovery.cookie, undefined, 'and by recovery code');
};

const signInAsOwner = async (email) => {
  const answer = await post('/auth/login', { email, password: OURS });
  // No second step: the one that was set belongs to somebody else's phone.
  assert.ok(answer.cookie, JSON.stringify(answer));
  return (method, path, body) => crowd.ask(answer.cookie, method, path, body);
};

const storeIds = async (call) =>
  (await call('GET', '/auth/session')).data.stores.map((store) => store.id).sort();

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('unconfirmed addresses', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_unconfirmed', { MAIL_TRANSPORT: 'memory' });
  pool = await createMysqlPool(api.database);
  crowd = people(api.url);
  owner = await crowd.signIn('dev@acme.test');
  assert.equal((await owner('POST', '/auth/switch-store', { storeId: US })).status, 200);
});

after(async () => {
  await api?.stop();
  await pool?.end();
});

describe('an address somebody else signed up with', { concurrency: 1 }, () => {
  test('an invitation asks for a new password, and shuts the earlier person out', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('invited');
    const token = await invite(stranger.email);
    await pool.query(
      "INSERT INTO app_tokens (id, app_id, store_id, user_id, token_type, token_hash, scopes) VALUES (UUID(), 'any-app', ?, ?, 'online', ?, '[]')",
      [US, stranger.userId, stranger.userId],
    );

    const { data: preview } = await crowd.ask(null, 'GET', `/auth/invitations/preview?token=${token}`);
    assert.deepEqual([preview.needsPassword, preview.startsAfresh], [true, true]);

    const bare = await post('/auth/invitations/accept', { token });
    assert.deepEqual([bare.status, bare.reason], [422, 'invitation.error.password']);

    assert.equal((await join(token)).status, 200);
    await assertShutOut(stranger);

    const real = await signInAsOwner(stranger.email);
    assert.deepEqual(await storeIds(real), [US], 'their own seat, and not the stranger’s shop');
    const { data: me } = await real('GET', '/auth/me');
    assert.deepEqual([me.firstName, me.emailVerified, me.mfaEnabled], ['Real', true, false]);
    assert.notEqual(me.id, stranger.userId);
    assert.equal((await real('POST', '/auth/switch-store', { storeId: US })).status, 200);
    assert.equal((await real('GET', '/content/pages')).status, 200);

    const left = async (sql) => Number(Object.values((await pool.query(sql, [stranger.userId]))[0][0])[0]);
    for (const [what, sql] of [
      ['app tokens', 'SELECT COUNT(*) FROM app_tokens WHERE revoked_at IS NULL AND user_id = ?'],
      ['sessions', 'SELECT COUNT(*) FROM sessions WHERE revoked_at IS NULL AND user_id = ?'],
      ['links', "SELECT COUNT(*) FROM verification_tokens WHERE status = 'pending' AND user_id = ?"],
      ['secrets', 'SELECT COUNT(*) FROM users WHERE (password_hash IS NOT NULL OR mfa_secret IS NOT NULL) AND id = ?'],
    ]) assert.equal(await left(sql), 0, `${what} left on the earlier account`);
    assert.equal(await left("SELECT COUNT(*) FROM users WHERE status = 'closed' AND id = ?"), 1);
  });

  test('a password reset does the same, and says so before it is used', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('reset');
    assert.equal((await post('/auth/forgot-password', { email: stranger.email })).status, 200);
    const token = await letterTo(stranger.email, '/reset-password');
    const asked = await crowd.ask(null, 'GET', `/auth/reset-password/preview?token=${token}`);
    assert.deepEqual([asked.status, asked.data.startsAfresh], [200, true]);

    assert.equal((await post('/auth/reset-password', { token, password: OURS, locale: 'fr' })).status, 200);
    await assertShutOut(stranger);
    const real = await signInAsOwner(stranger.email);
    assert.deepEqual(await storeIds(real), [], 'nothing the stranger made became theirs');
    const { data: me } = await real('GET', '/auth/me');
    assert.deepEqual([me.emailVerified, me.locale, me.firstName ?? ''], [true, 'fr-FR', '']);

    // The letter from the sign-up is still in that mailbox. It opens nothing.
    const old = await post('/auth/verify-email', {
      token: await letterTo(stranger.email, '/verify-email'), password: THEIRS,
    });
    assert.equal(old.status, 400);
  });

  test('a confirmation link alone confirms nobody’s password', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('confirm');
    const token = await letterTo(stranger.email, '/verify-email');

    const pressed = await post('/auth/verify-email', { token });
    assert.deepEqual([pressed.status, pressed.reason], [403, 'auth.confirm.password']);
    const guessed = await post('/auth/verify-email', { token, password: OURS });
    assert.deepEqual([guessed.status, guessed.reason], [403, 'auth.confirm.wrongPassword']);
    const passerBy = await crowd.signUp('passer-by');
    assert.equal((await passerBy('POST', '/auth/verify-email', { token })).status, 403, 'another account');
    assert.equal((await stranger.session('GET', '/auth/me')).data.emailVerified, false);
  });

  test('whoever signed up confirms in the session that did, or with the password', async (t) => {
    if (!api) return t.skip();
    const here = await crowd.signUp('same-browser');
    const byLink = await letterTo(crowd.address('same-browser'), '/verify-email');
    assert.equal((await here('POST', '/auth/verify-email', { token: byLink })).status, 200);
    assert.equal((await here('GET', '/auth/me')).data.emailVerified, true);

    const elsewhere = await crowd.signUp('other-phone');
    const token = await letterTo(crowd.address('other-phone'), '/verify-email');
    assert.equal((await post('/auth/verify-email', { token, password: THEIRS })).status, 200);
    assert.equal((await elsewhere('GET', '/auth/me')).data.emailVerified, true);
  });

  test('a confirmed account keeps its password, codes, stores and sessions', async (t) => {
    if (!api) return t.skip();
    const theirs = await crowd.signUp('settled');
    const email = crowd.address('settled');
    await theirs('POST', '/auth/verify-email', { token: await letterTo(email, '/verify-email') });
    const { data: me } = await theirs('GET', '/auth/me');

    const token = await invite(email);
    const { data: preview } = await crowd.ask(null, 'GET', `/auth/invitations/preview?token=${token}`);
    assert.deepEqual([preview.needsPassword, preview.startsAfresh], [false, false]);
    // A password sent along changes nothing: this link is not a reset.
    assert.equal((await join(token)).status, 200);
    assert.equal((await post('/auth/login', { email, password: OURS })).status, 401);
    assert.deepEqual(await storeIds(theirs), [US]);
    assert.equal((await theirs('GET', '/auth/me')).data.id, me.id);

    await post('/auth/forgot-password', { email });
    const reset = await letterTo(email, '/reset-password');
    const asked = await crowd.ask(null, 'GET', `/auth/reset-password/preview?token=${reset}`);
    assert.equal(asked.data.startsAfresh, false);
    assert.equal((await post('/auth/reset-password', { token: reset, password: OURS, locale: 'fr' })).status, 200);
    const again = await signInAsOwner(email);
    assert.equal((await again('GET', '/auth/me')).data.locale, me.locale);
    assert.deepEqual(await storeIds(again), [US], 'a reset keeps what is theirs');
    assert.equal((await theirs('GET', '/auth/session')).data, null, 'and ends every session');
  });

  test('two organisations inviting the same address: one password, both seats', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('twice');
    const other = await crowd.signUp('other-company');
    const { data: shop } = await other('POST', '/stores', {
      name: 'Other company', handle: `other-${Date.now().toString(36)}`, type: 'live',
    });
    const theirStore = shop.id ?? shop.store.id;
    await other('POST', '/auth/switch-store', { storeId: theirStore });
    const first = await invite(stranger.email);
    const second = await invite(stranger.email, other, [theirStore]);

    // Both at once, twice each. Nobody is left half way whichever is quicker.
    const answers = await Promise.all([join(first), join(second), join(first), join(second)]);
    for (const { status, reason } of answers) assert.ok(status === 200 || status === 422, `${status} ${reason}`);
    for (const token of [first, second]) await join(token);

    await assertShutOut(stranger);
    assert.deepEqual(await storeIds(await signInAsOwner(stranger.email)), [US, theirStore].sort());
    const [[{ accounts }]] = await pool.query('SELECT COUNT(*) AS accounts FROM users WHERE email = ?', [stranger.email]);
    assert.equal(Number(accounts), 1);
  });

  test('an account an operator suspended is not reopened by a link', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('suspended');
    await post('/auth/forgot-password', { email: stranger.email });
    const token = await letterTo(stranger.email, '/reset-password');
    await pool.query("UPDATE users SET status = 'suspended' WHERE id = ?", [stranger.userId]);
    assert.equal((await post('/auth/reset-password', { token, password: OURS })).status, 200);
    const refused = await post('/auth/login', { email: stranger.email, password: OURS });
    assert.deepEqual([refused.status, refused.reason], [401, 'auth.error.inactive']);
    await assertShutOut(stranger);
  });

  test('somebody invited who asks for a reset first can sign in and still join', async (t) => {
    if (!api) return t.skip();
    const email = crowd.address('reset-first');
    const token = await invite(email);
    await post('/auth/forgot-password', { email });
    const reset = await letterTo(email, '/reset-password');
    const asked = await crowd.ask(null, 'GET', `/auth/reset-password/preview?token=${reset}`);
    assert.equal(asked.data.startsAfresh, false, 'nobody was there before');
    assert.equal((await post('/auth/reset-password', { token: reset, password: OURS })).status, 200);
    assert.equal((await join(token)).status, 200);
    assert.deepEqual(await storeIds(await signInAsOwner(email)), [US]);
  });

  test('a stranger asking learns nothing about which addresses have accounts', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('asked-about');
    const known = await post('/auth/forgot-password', { email: stranger.email });
    const unknown = await post('/auth/forgot-password', { email: crowd.address('nobody-at-all') });
    assert.deepEqual([known.status, known.data], [unknown.status, unknown.data]);
    for (const path of ['/auth/reset-password/preview', '/auth/invitations/preview']) {
      const answer = await crowd.ask(null, 'GET', `${path}?token=made-up`);
      assert.ok(answer.status >= 400 && answer.status < 500, `${path} ${answer.status}`);
      assert.ok(!JSON.stringify(answer).includes('@'));
    }
  });
});
