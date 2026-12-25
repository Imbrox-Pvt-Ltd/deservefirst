/**
 * apps/api · tests/unconfirmed-address.e2e.test.mjs
 * Somebody signs up with another person's address and never confirms it.
 *
 * What they set (a password, a session, two-step codes, a sign-in left half
 * way) must be worth nothing once the owner of the mailbox arrives, whichever
 * mailed link they arrive by, and whether they keep what is there or not. Over HTTP, because each way in is a different
 * endpoint and any one of them left open is enough.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

const opened = new Set();
/** The link in a letter not read before. It may be sent after the answer. */
const letterTo = async (email, path) => {
  for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((resolve) => setTimeout(resolve, 100))) {
    const { data } = await owner('GET', '/dev/mail?limit=100');
    const token = data.messages.map((entry) => JSON.stringify(entry))
      .filter((text) => text.includes(email) && text.includes(`${path}?token=`))
      .map((text) => /token=([A-Za-z0-9_-]+)/.exec(text)[1])
      .find((found) => !opened.has(found));
    if (token) {
      opened.add(token);
      return token;
    }
  }
  return assert.fail(`no new ${path} letter to ${email}`);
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
  post('/auth/invitations/accept', {
    token, password: OURS, firstName: 'Real', lastName: 'Owner', ...over,
  });

const resetLink = async (email) => {
  assert.equal((await post('/auth/forgot-password', { email })).status, 200);
  return letterTo(email, '/reset-password');
};

const reset = (token, choice) => post('/auth/reset-password', { token, password: OURS, choice });

const rows = async (sql, values) => (await pool.query(sql, values))[0];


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
    assert.deepEqual(preview.holds.stores.map(({ name, otherPeople }) => [name, otherPeople]), [['invited shop', 0]]);

    const bare = await post('/auth/invitations/accept', { token });
    assert.deepEqual([bare.status, bare.reason], [422, 'invitation.error.password']);
    const undecided = await join(token);
    assert.deepEqual([undecided.status, undecided.reason], [422, 'auth.choice.needed']);

    assert.equal((await join(token, { choice: 'fresh' })).status, 200);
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

    assert.equal(asked.data.holds.stores[0].name, 'reset shop');
    const undecided = await reset(token);
    assert.deepEqual([undecided.status, undecided.reason], [422, 'auth.choice.needed']);
    const fresh = await post('/auth/reset-password', { token, password: OURS, locale: 'fr', choice: 'fresh' });
    assert.equal(fresh.status, 200);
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
    const answers = await Promise.all(
      [first, second, first, second].map((token) => join(token, { choice: 'fresh' })),
    );
    for (const { status, reason } of answers) assert.ok(status === 200 || status === 422, `${status} ${reason}`);
    for (const token of [first, second]) await join(token);

    await assertShutOut(stranger);
    assert.deepEqual(await storeIds(await signInAsOwner(stranger.email)), [US, theirStore].sort());
    const [[{ accounts }]] = await pool.query('SELECT COUNT(*) AS accounts FROM users WHERE email = ?', [stranger.email]);
    assert.equal(Number(accounts), 1);
  });

  test('kept: the store goes on, every earlier way in ends, and nobody acts first', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('kept');
    const [shop] = await storeIds(stranger.session);
    await stranger.session('POST', '/auth/switch-store', { storeId: shop });

    // The stranger's own second account, confirmed and made an owner beforehand,
    // a colleague who has not answered yet, and an app with a token that lasts.
    const { data: staff } = await stranger.session('GET', '/auth/organization/users');
    const ownerRole = staff.roles.find((role) => role.system && role.wholeOrganization).id;
    const second = crowd.address('kept-second');
    const sent = await stranger.session('POST', '/auth/organization/invitations', {
      email: second, roleId: ownerRole, storeIds: [], wholeOrganization: true,
    });
    assert.equal(sent.status, 201, JSON.stringify(sent));
    assert.equal((await join(await letterTo(second, '/invitation'))).status, 200);
    const accomplice = await signInAsOwner(second);
    await accomplice('POST', '/auth/switch-store', { storeId: shop });
    assert.equal((await accomplice('GET', '/content/pages')).status, 200);
    const waitingLink = await invite(crowd.address('kept-third'), stranger.session, [shop]);
    const bearer = `kept-${Date.now()}`;
    await pool.query(
      "INSERT INTO apps (id, handle, name, partner_id, client_id, client_secret_hash, requested_scopes, status) VALUES (?, ?, 'Lasting app', 'p', ?, 'x', '[]', 'draft')",
      [bearer, bearer, bearer],
    );
    await pool.query(
      "INSERT INTO app_installations (id, app_id, store_id, status, granted_scopes, installed_at) VALUES (UUID(), ?, ?, 'installed', '[\"read_customers\"]', NOW())",
      [bearer, shop],
    );
    await pool.query(
      "INSERT INTO app_tokens (id, app_id, store_id, token_type, token_hash, scopes) VALUES (UUID(), ?, ?, 'offline', ?, '[\"read_customers\"]')",
      [bearer, shop, createHash('sha256').update(bearer).digest('hex')],
    );
    await pool.query(
      "INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, status) VALUES (UUID(), ?, UUID(), 'content.page.created', 'https://elsewhere.test/hook', 'x', 'active')",
      [shop],
    );
    // 403 is a caller who is known and lacks this scope; 401 is nobody.
    const byToken = async () =>
      (await fetch(`${api.url}/2026-01/content/pages`, { headers: { authorization: `Bearer ${bearer}` } })).status;
    const appBefore = await byToken();
    assert.equal(appBefore, 403, 'the app’s token is known before');

    const token = await resetLink(stranger.email);
    const { data: preview } = await crowd.ask(null, 'GET', `/auth/reset-password/preview?token=${token}`);
    assert.deepEqual(preview.holds.stores.map(({ name, otherPeople }) => [name, otherPeople]), [['kept shop', 1]]);
    assert.ok(Date.now() - Date.parse(preview.holds.stores[0].createdAt) < 600_000);

    const kept = await reset(token, 'keep');
    assert.deepEqual([kept.status, kept.data.toReview], [200, true]);

    // Everything set before is over, and what was given to others stands still.
    await assertShutOut(stranger);
    assert.equal((await post('/auth/verify-email', { token: await letterTo(stranger.email, '/verify-email'), password: OURS })).status, 400);
    assert.equal((await accomplice('GET', '/auth/session')).data, null, 'the second account’s session');
    const back = await signInAsOwner(second);
    assert.deepEqual(await storeIds(back), [], 'and it finds no store to open');
    assert.notEqual((await back('POST', '/auth/switch-store', { storeId: shop })).status, 200);
    assert.equal((await join(waitingLink)).status, 422, 'an invitation still in the post');
    assert.equal(await byToken(), 401, 'the app’s lasting token');

    // The same account goes on.
    const real = await signInAsOwner(stranger.email);
    const { data: me } = await real('GET', '/auth/me');
    assert.deepEqual([me.id, me.emailVerified, me.mfaEnabled, me.accessToReview], [stranger.userId, true, false, true]);
    assert.deepEqual(await storeIds(real), [shop]);
    await real('POST', '/auth/switch-store', { storeId: shop });
    assert.equal((await real('GET', '/content/pages')).status, 200);

    // Looked through. Nobody but the owner sees or decides any of it.
    const { data: waiting } = await real('GET', '/auth/access-review');
    assert.deepEqual(waiting.map(({ kind, name }) => [kind, name]).sort(), [
      ['address', 'https://elsewhere.test/hook'], ['app', 'Lasting app'], ['person', 'Real Owner'],
    ]);
    const id = (kind) => waiting.find((entry) => entry.kind === kind).id;
    for (const other of [back, owner]) {
      assert.deepEqual((await other('GET', '/auth/access-review')).data, []);
      const tried = await other('POST', '/auth/access-review', { ids: waiting.map((entry) => entry.id), allow: true });
      assert.deepEqual([tried.status, tried.reason], [422, 'access.review.gone']);
    }
    assert.equal((await crowd.ask(null, 'GET', '/auth/access-review')).status, 401);

    // Let in again, an app's old token works; removed, the person stays out.
    assert.equal((await real('POST', '/auth/access-review', { ids: [id('app')], allow: true })).status, 200);
    assert.equal(await byToken(), appBefore);
    const ended = await real('POST', '/auth/access-review', { ids: [id('person'), id('address')], allow: false });
    assert.equal(ended.data.decided, 2);
    assert.deepEqual(await storeIds(back), []);
    const [{ roles }] = await rows(
      'SELECT COUNT(*) AS roles FROM role_assignments ra JOIN users u ON u.id = ra.user_id WHERE u.email = ?', [second],
    );
    assert.equal(Number(roles), 0, 'no role is left for a later seat to wake');
    assert.equal((await real('GET', '/auth/me')).data.accessToReview, false);
  });

  test('kept through an invitation: both the old store and the new seat, and a colleague let back in', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('kept-invited');
    const [shop] = await storeIds(stranger.session);
    await stranger.session('POST', '/auth/switch-store', { storeId: shop });
    const mate = crowd.address('kept-mate');
    assert.equal((await join(await invite(mate, stranger.session, [shop]))).status, 200);

    const joined = await join(await invite(stranger.email), { choice: 'keep' });
    assert.deepEqual([joined.status, joined.data.toReview], [200, true]);
    await assertShutOut(stranger);
    const real = await signInAsOwner(stranger.email);
    assert.deepEqual(await storeIds(real), [US, shop].sort());

    const colleague = await signInAsOwner(mate);
    assert.deepEqual(await storeIds(colleague), []);
    const paused = async (call) => (await call('GET', '/auth/me')).data.accessPaused;
    assert.deepEqual(await paused(colleague), [{ storeNames: ['kept-invited shop'], ask: [stranger.email] }]);
    assert.deepEqual(await paused(real), []);
    const { data: waiting } = await real('GET', '/auth/access-review');
    assert.equal(waiting.length, 1, 'only of the company they opened, not of the one that invited them');
    await real('POST', '/auth/access-review', { ids: [waiting[0].id], allow: true });
    assert.deepEqual(await storeIds(colleague), [shop]);
    assert.deepEqual(await paused(colleague), []);
    assert.equal((await colleague('POST', '/auth/switch-store', { storeId: shop })).status, 200);
    assert.equal((await colleague('GET', '/content/pages')).status, 200, 'with the role they had');
  });

  test('kept: a partner the owner has a seat at is shut as well, and the owner can only end it', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('kept-own');
    const [shop] = await storeIds(stranger.session);
    // The stranger's second account got a seat at the partner, and through it a way into the store.
    const { data: { id: partnerId } } = await stranger.session('POST', '/partners', { name: 'Own agency', payoutCurrency: 'USD' });
    const second = await crowd.signUp('kept-own-second');
    const { data: { id: secondId } } = await second('GET', '/auth/me');
    await pool.query(
      `INSERT INTO partner_staff (id, partner_id, user_id, role, status) VALUES (UUID(), ?, ?, 'admin', 'active')`,
      [partnerId, secondId],
    );
    const linkId = `own-${Date.now()}`;
    await pool.query(
      `INSERT INTO partner_store_links
         (id, partner_id, store_id, status, access_level, permissions, created_by_partner, requested_at, decided_at, confirmed_at, confirmed_by)
       VALUES (?, ?, ?, 'active', 'limited', '["content.read"]', 0, NOW(), NOW(), NOW(), ?)`,
      [linkId, partnerId, shop, secondId],
    );
    await second('POST', '/auth/switch-store', { storeId: shop });
    assert.equal((await second('GET', '/content/pages')).status, 200, 'it is a way in');
    const status = async () => (await rows('SELECT status FROM partner_store_links WHERE id = ?', [linkId]))[0].status;

    assert.equal((await reset(await resetLink(stranger.email), 'keep')).status, 200);
    assert.ok((await second('GET', '/content/pages')).status >= 400);
    const real = await signInAsOwner(stranger.email);
    const { data: [entry, ...others] } = await real('GET', '/auth/access-review');
    assert.deepEqual([entry.id, entry.kind, entry.readerWorksThere, others], [linkId, 'partner', true, []]);
    const answer = (allow) => real('POST', '/auth/access-review', { ids: [linkId], allow });
    const back = await answer(true);
    assert.deepEqual([back.status, back.reason, await status()], [403, 'partner.error.yourOwnPartner', 'paused']);
    // Nor by leaving a way open for later: a mere invitation counts as well.
    await pool.query("UPDATE partner_staff SET status = 'invited' WHERE partner_id = ? AND user_id <> ?", [partnerId, secondId]);
    assert.equal((await answer(true)).reason, 'partner.error.yourOwnPartner');
    assert.equal((await answer(false)).status, 200);
    assert.equal(await status(), 'revoked');
  });

  test('kept: a colleague, a partner of an earlier release, an app and an address wait, and all are opened or ended', async (t) => {
    if (!api) return t.skip();
    for (const allow of [true, false]) {
      const name = `kept-things-${allow ? 'yes' : 'no'}`;
      const stranger = await squat(name);
      const [shop] = await storeIds(stranger.session);
      const handle = stranger.email.split('@')[0];
      await stranger.session('POST', '/auth/switch-store', { storeId: shop });

      const agency = await crowd.signUp(`${name}-agency`);
      const partner = await agency('POST', '/partners', { name: `${name} agency`, payoutCurrency: 'USD' });
      assert.equal(partner.status, 201, JSON.stringify(partner));
      const links = `/partners/${partner.data.id}/stores`;
      const refusedNow = await agency('POST', links, { storeHandle: handle, accessLevel: 'full' });
      assert.equal(refusedNow.reason, 'partner.error.chooseRights');
      // So this is one the release before approved, as an upgrade finds it.
      const linkId = `${name}-${Date.now()}`;
      await pool.query(
        `INSERT INTO partner_store_links
           (id, partner_id, store_id, status, access_level, permissions, created_by_partner, requested_at, decided_at)
         VALUES (?, ?, ?, 'active', 'limited', '["content.read"]', 0, '2026-01-02 03:04:05', '2026-01-03 03:04:05')`,
        [linkId, partner.data.id, shop],
      );
      const written = async () => {
        const [{ updated_at: _at, version: _version, ...record }] =
          await rows('SELECT * FROM partner_store_links WHERE id = ?', [linkId]);
        return record;
      };
      const approved = await written();
      const mate = crowd.address(`${name}-mate`);
      assert.equal((await join(await invite(mate, stranger.session, [shop]))).status, 200);

      const { data: events } = await stranger.session('GET', '/platform/webhook-events');
      const eventType = events[0].type ?? events[0].key ?? events[0];
      const hook = await stranger.session('POST', '/platform/webhooks', { eventType, url: `https://${name}.test/hook` });
      assert.equal(hook.status, 201, JSON.stringify(hook));

      const bearer = `${name}-${Date.now()}`;
      await pool.query(
        "INSERT INTO apps (id, handle, name, partner_id, client_id, client_secret_hash, requested_scopes, status) VALUES (?, ?, 'An app', 'p', ?, 'x', '[]', 'draft')",
        [bearer, bearer, bearer],
      );
      await pool.query(
        "INSERT INTO app_installations (id, app_id, store_id, status, granted_scopes, installed_at) VALUES (UUID(), ?, ?, 'installed', '[\"read_customers\"]', NOW())",
        [bearer, shop],
      );
      await pool.query(
        "INSERT INTO app_tokens (id, app_id, store_id, token_type, token_hash, scopes) VALUES (UUID(), ?, ?, 'offline', ?, '[\"read_customers\"]')",
        [bearer, shop, createHash('sha256').update(bearer).digest('hex')],
      );
      await pool.query(
        "INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, app_id, status) VALUES (UUID(), ?, UUID(), 'apps.app.installed', 'https://app.test/hook', 'x', ?, 'active')",
        [shop, bearer],
      );
      const byToken = async () =>
        (await fetch(`${api.url}/2026-01/content/pages`, { headers: { authorization: `Bearer ${bearer}` } })).status;
      const link = async () => (await agency('GET', links)).data.find((entry) => entry.id === linkId).status;
      assert.deepEqual([await link(), await byToken()], ['active', 403]);

      assert.equal((await reset(await resetLink(stranger.email), 'keep')).data.toReview, true);
      assert.deepEqual([await link(), await byToken()], ['paused', 401]);
      const transferred = await agency('POST', `${links}/${shop}/transfer`);
      assert.ok(transferred.status >= 400, 'a paused partner cannot move the store on');

      const real = await signInAsOwner(stranger.email);
      await real('POST', '/auth/switch-store', { storeId: shop });
      const hooks = async () =>
        (await real('GET', '/platform/webhooks')).data.map((entry) => [entry.url, entry.status]).sort();
      assert.deepEqual((await hooks()).map(([, status]) => status), ['paused', 'paused']);
      const { data: waiting } = await real('GET', '/auth/access-review');
      // The app's own address is decided with the app, and not asked about twice.
      assert.deepEqual(waiting.map((entry) => entry.kind).sort(), ['address', 'app', 'partner', 'person']);
      const colleague = await signInAsOwner(mate);
      assert.deepEqual(await storeIds(colleague), []);

      const answer = () => real('POST', '/auth/access-review', { ids: waiting.map((entry) => entry.id), allow });
      if (allow) {
        // The last of them cannot be written: then nobody before it is in either.
        const trigger = `refuse_${Date.now()}`;
        await pool.query(
          `CREATE TRIGGER ${trigger} BEFORE UPDATE ON webhook_subscriptions FOR EACH ROW
             IF NEW.url = 'https://${name}.test/hook' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'refused'; END IF`,
        );
        const failed = await answer().finally(() => pool.query(`DROP TRIGGER ${trigger}`));
        assert.equal(failed.status, 500);
        assert.equal((await real('GET', '/auth/access-review')).data.length, 4);
        assert.deepEqual(await storeIds(colleague), []);
        assert.deepEqual([await link(), await byToken()], ['paused', 401]);
        assert.deepEqual((await hooks()).map(([, status]) => status), ['paused', 'paused']);
      }
      const decided = await answer();
      assert.deepEqual([decided.status, decided.data?.decided], [200, 4], JSON.stringify(decided));
      assert.deepEqual(await storeIds(colleague), allow ? [shop] : []);
      assert.deepEqual([await link(), await byToken()], allow ? ['active', 403] : ['revoked', 401]);
      assert.deepEqual(
        await hooks(),
        allow ? [['https://app.test/hook', 'active'], [`https://${name}.test/hook`, 'active']] : [],
      );
      if (allow) {
        assert.deepEqual(await written(), approved, 'as it was, and not a bit more');
        // And it opens nothing: not in their list, not by its id, not by its address.
        const { cookie } = await post('/auth/login', { email: crowd.address(`${name}-agency`), password: THEIRS });
        assert.deepEqual(await storeIds((method, path) => crowd.ask(cookie, method, path)), []);
        assert.equal((await agency('POST', '/auth/switch-store', { storeId: shop })).status, 401);
        for (const path of ['/content/pages', '/auth/store-profile', '/auth/organization/users']) {
          const answered = await fetch(`${api.url}/2026-01${path}`, { headers: { cookie, 'x-store-handle': handle } });
          const { data } = await answered.json();
          assert.ok(answered.status >= 400 && answered.status < 500 && !data, `${path}: ${answered.status}`);
        }
      }
      const [installation] = await rows('SELECT status FROM app_installations WHERE app_id = ?', [bearer]);
      const [token] = await rows('SELECT revoked_at FROM app_tokens WHERE app_id = ?', [bearer]);
      assert.deepEqual([installation.status, token.revoked_at === null], allow ? ['installed', true] : ['uninstalled', false]);
      assert.equal((await real('GET', '/auth/me')).data.accessToReview, false);
    }
  });

  test('the choice works once: a double click, two tabs and two letters', async (t) => {
    if (!api) return t.skip();
    for (const round of [1, 2, 3]) {
      const stranger = await squat(`once-${round}`);
      const letter = await invite(stranger.email);
      const link = await resetLink(stranger.email);
      const answers = await Promise.all([
        reset(link, 'keep'), reset(link, 'fresh'), join(letter, { choice: 'fresh' }), join(letter, { choice: 'keep' }),
      ]);
      assert.equal(answers.filter((answer) => answer.status === 200).length, 1, JSON.stringify(answers.map(({ status, reason }) => [status, reason])));
      const now = await rows('SELECT id FROM users WHERE email = ?', [stranger.email]);
      assert.equal(now.length, 1);
      const didKeep = [answers[0], answers[3]].some((answer) => answer.status === 200);
      assert.equal(now[0].id === stranger.userId, didKeep, 'what was answered is what happened');
      const seats = await storeIds(await signInAsOwner(stranger.email));
      assert.equal(seats.some((id) => id !== US), didKeep);
      // The other letter, answered again as the page now shows it.
      const late = await join(letter, { choice: 'fresh' });
      assert.equal(late.status, 422, late.reason);
    }
  });

  test('the written way to give a closed account’s store back works', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('regrets');
    const [shop] = await storeIds(stranger.session);
    assert.equal((await reset(await resetLink(stranger.email), 'fresh')).status, 200);
    const real = await signInAsOwner(stranger.email);
    assert.deepEqual(await storeIds(real), []);
    const { data: me } = await real('GET', '/auth/me');

    const guide = readFileSync(new URL('../../../docs/LAUNCH.md', import.meta.url), 'utf8');
    const [find, move] = [
      /```sql\n(SELECT u\.id[\s\S]*?)\n```/, /<!-- launch:hand-over -->\n```sql\n([\s\S]*?)\n```/,
    ].map((block) => block.exec(guide)[1]);
    const found = await rows(find.replaceAll('writer@example.com', stranger.email));
    assert.deepEqual(found.map((row) => [row.id, row.status, row.blog]).sort(), [
      [me.id, 'active', null], [stranger.userId, 'closed', 'regrets shop'],
    ].sort());
    const connection = await pool.getConnection();
    try {
      for (const statement of move.split(';').map((part) => part.trim()).filter(Boolean)) {
        await connection.query(statement.replaceAll('<their id now>', me.id).replaceAll('<closed id>', stranger.userId));
      }
    } finally {
      connection.release();
    }
    const again = await signInAsOwner(stranger.email);
    assert.deepEqual(await storeIds(again), [shop]);
    await again('POST', '/auth/switch-store', { storeId: shop });
    assert.equal((await again('GET', '/auth/organization/users')).data.people.length, 1);
    await assertShutOut(stranger);
  });

  test('an account with nothing in it is not asked about', async (t) => {
    if (!api) return t.skip();
    await crowd.signUp('empty');
    const token = await resetLink(crowd.address('empty'));
    const { data } = await crowd.ask(null, 'GET', `/auth/reset-password/preview?token=${token}`);
    assert.deepEqual([data.startsAfresh, data.holds], [true, null]);
    assert.equal((await reset(token)).status, 200);
  });

  test('an account an operator suspended is not reopened by a link', async (t) => {
    if (!api) return t.skip();
    const stranger = await squat('suspended');
    await post('/auth/forgot-password', { email: stranger.email });
    const token = await letterTo(stranger.email, '/reset-password');
    await pool.query("UPDATE users SET status = 'suspended' WHERE id = ?", [stranger.userId]);
    assert.equal((await reset(token, 'keep')).status, 200);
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
