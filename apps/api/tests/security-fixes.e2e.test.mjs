/**
 * apps/api · tests/security-fixes.e2e.test.mjs
 * The attacks a security review found a way through with, over HTTP: an
 * organization's rules, its partner's, the second step, and signing out. Each
 * states what holds; the ones beside them say what still has to work.
 *
 * Its own API, which trusts this machine as its proxy, so each person comes
 * from an address of their own.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { generateTotp } from '../dist/auth/domain/mfa.js';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { PASSWORD } from './people.mjs';

const SKIP = OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}`;
const run = Date.now().toString(36);
const V = '/2026-01';
const OFFICE = '203.0.113.7';
const EXTRA = { TRUSTED_PROXIES: '127.0.0.1', MAIL_TRANSPORT: 'memory' };
let api, pool, next = 10;

const ask = async (who, method, path, body, from = who.from ?? OFFICE) => {
  const response = await fetch(`${api.url}${V}${path}`, {
    method,
    headers: {
      ...(from ? { 'x-forwarded-for': from } : {}),
      ...(who.cookie ? { cookie: who.cookie } : {}),
      ...(who.token ? { authorization: `Bearer ${who.token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 429 && !who.once) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return ask(who, method, path, body, from);
  }
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  return {
    status: response.status, data: json.data, json, reason: json.errors?.[0]?.reason,
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};
const ok = (answer) => {
  assert.ok(answer.status < 300, JSON.stringify([answer.status, answer.json]).slice(0, 600));
  return answer;
};
const rows = async (sql, values) => (await pool.query(sql, values))[0];
const address = (name) => `${name}-${run}@fixed.test`;
const signUp = async (name) => {
  const from = `198.51.100.${next++}`;
  const { data } = ok(await ask({ from }, 'POST', '/auth/login', { email: address(name), intent: 'signup' }));
  const made = ok(await ask({ from }, 'POST', '/auth/login', { rid: data.rid, newPassword: PASSWORD, firstName: name, lastName: 'Fixed' }));
  return { cookie: made.cookie, email: address(name), from };
};
const signIn = async (email, from = `198.51.100.${next++}`) => {
  const answer = ok(await ask({ from }, 'POST', '/auth/login', { email, password: PASSWORD }));
  return { cookie: answer.cookie, email, from, step: answer.data.step, rid: answer.data.rid };
};
const enter = (who, storeId) => ask(who, 'POST', '/auth/switch-store', { storeId });
const openStore = async (who, name) => {
  const { data } = ok(await ask(who, 'POST', '/stores', { name, handle: `${name.toLowerCase()}-${run}`, type: 'live' }));
  ok(await enter(who, data.id));
  return data.id;
};
const partnerOf = async (who, name) => ok(await ask(who, 'POST', '/partners', { name: `${name} ${run}` })).data.id;
const enrol = async (who) => {
  const { data } = ok(await ask(who, 'POST', '/auth/mfa/begin', {}));
  const on = ok(await ask(who, 'POST', '/auth/mfa/confirm', { code: generateTotp(data.secret, Date.now() - 30_000) }));
  who.recovery = on.data.recoveryCodes;
  return data.secret;
};
const letterTo = async (email, kind = /token=([A-Za-z0-9_-]+)/) => {
  const { data } = ok(await ask({ from: null }, 'GET', '/dev/mail?limit=100', undefined, null));
  const letter = data.messages.find((message) => JSON.stringify(message.to).includes(email));
  return letter ? { letter, token: kind.exec(JSON.stringify(letter))?.[1] } : null;
};
const hire = async (owner, name, storeIds, preset) => {
  const { data: { roles } } = ok(await ask(owner, 'GET', '/auth/organization/users'));
  const role = roles.find((entry) => (preset ? entry.preset === preset : entry.name === 'Store administrator'));
  ok(await ask(owner, 'POST', '/auth/organization/invitations', { email: address(name), roleId: role.id, storeIds }));
  const { token } = await letterTo(address(name));
  ok(await ask({}, 'POST', '/auth/invitations/accept', { token, password: PASSWORD, firstName: name, lastName: 'Fixed' }));
  return signIn(address(name));
};
const READS = '/content/pages?limit=1';
const SECURITY = '/auth/organization/security';
const POLICIES = '/auth/organization/network-policies';
const setUp = (who, on) => ask(who, 'PATCH', SECURITY, { requireSecureSignIn: on });
const both = (code, useRecoveryCode = false) => ({ password: PASSWORD, code, useRecoveryCode });

before(async () => {
  if (SKIP) return;
  api = await startOwnApi('_security_fixes', EXTRA);
  pool = await createMysqlPool(api.database);
}, { timeout: PREPARING_MS });
after(async () => { await api?.stop(); await pool?.end(); });

describe('a partner in a client’s store', { skip: SKIP, concurrency: 1 }, () => {
  let owner, shop, agency, partnerId, link;
  const give = async (permissions) => {
    const asked = ok(await ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions }));
    link = asked.data.id;
    ok(await ask(owner, 'POST', `/auth/partner-access/${link}/decide`, { grant: true, permissions }));
    ok(await enter(agency, shop));
  };
  const leave = async () => ok(await ask(agency, 'DELETE', `/partners/${partnerId}/stores/${shop}/access`));

  before(async () => {
    owner = await signUp('client');
    shop = await openStore(owner, 'Client');
    agency = await signUp('agency');
    partnerId = await partnerOf(agency, 'Agency');
  });

  test('is judged by the partner’s own rules as well', async () => {
    await give(['content.read']);
    const home = ok(await ask(agency, 'POST', '/stores', { name: 'Desk', handle: `desk-${run}`, partnerId })).data.id;
    ok(await enter(agency, home));
    await enrol(agency);
    ok(await ask(agency, 'PATCH', SECURITY, { requireSecureSignIn: true }));
    // A helper with a seat and no second step.
    const helper = await signUp('helper');
    const [{ id }] = await rows('SELECT id FROM users WHERE email = ?', [address('helper')]);
    const seat = ok(await ask(agency, 'POST', `/partners/${partnerId}/staff`, { userId: id, role: 'admin' })).data.id;
    await pool.query("UPDATE partner_staff SET status = 'active' WHERE id = ?", [seat]);
    assert.equal((await ask(helper, 'GET', `/partners/${partnerId}`)).reason, 'access.denied.secureSignIn');
    await enter(helper, shop);
    const reads = await ask(helper, 'GET', READS);
    ok(await ask(agency, 'PATCH', SECURITY, { requireSecureSignIn: false }));
    ok(await enter(agency, shop));
    await leave();
    assert.notEqual(reads.status, 200, 'kept out of the partner, let into its client');
  });
  test('is told whose rule it is, and the client’s own comes first', async () => {
    await give(['content.read']);
    const home = (await rows("SELECT id FROM stores WHERE handle = ?", [`desk-${run}`]))[0].id;
    ok(await enter(agency, home));
    const office = { name: 'Desk', addresses: [agency.from], appliesTo: 'people', enabled: true };
    const { data: { id } } = ok(await ask(agency, 'POST', POLICIES, office));
    ok(await enter(agency, shop));
    ok(await ask(agency, 'GET', READS));

    const outside = { ...agency, from: '192.0.2.200' };
    assert.equal((await ask(outside, 'GET', READS)).reason, 'access.denied.networkAddress');
    const session = async (who) => ok(await ask(who, 'GET', '/auth/session')).data;
    const { storeId, permissions, refused } = await session(outside);
    assert.deepEqual([storeId, permissions, refused.storeId, refused.byPartner], [null, [], shop, true]);

    ok(await setUp(await proved(owner), true));
    const { refused: here } = await session(agency);
    // The partner's owner has a second step, and gave a code when it was set up.
    assert.equal(here, null);
    await pool.query('UPDATE sessions SET second_step = 0 WHERE user_id = (SELECT id FROM users WHERE email = ?)', [agency.email]);
    const clients = await session(outside);
    assert.deepEqual([clients.refused.reason, clients.refused.byPartner], ['access.denied.secureSignInAgain', false]);
    await pool.query('UPDATE sessions SET second_step = 1 WHERE user_id = (SELECT id FROM users WHERE email = ?)', [agency.email]);

    ok(await setUp(owner, false));
    ok(await enter(agency, home));
    ok(await ask(agency, 'DELETE', `${POLICIES}/${id}`));
  });
  /** Somebody whose session has a second step. */
  const proved = async (who) => { await enrol(who); return who; };
});

describe('an organization’s rules', { skip: SKIP, concurrency: 1 }, () => {
  let owner, shop, clerk;
  before(async () => {
    owner = await signUp('boss');
    shop = await openStore(owner, 'Rules');
    clerk = await hire(owner, 'clerk', [shop]);
    ok(await enter(clerk, shop));
  });

  test('a session that gave no code cannot make itself one that did, with the password alone', async () => {
    const old = await signIn(owner.email);
    ok(await enter(old, shop));
    await enrol(owner);
    ok(await ask(owner, 'PATCH', SECURITY, { requireSecureSignIn: true }));
    assert.equal((await ask(old, 'GET', READS)).reason, 'access.denied.secureSignInAgain');
    // New recovery codes for the password, one of them spent as a second step. The owner's authenticator goes on working.
    const codes = await ask(old, 'POST', '/auth/mfa/recovery-codes', { password: PASSWORD });
    if (codes.status === 200) {
      const again = await signIn(owner.email);
      const done = await ask(again, 'POST', '/auth/login', { rid: again.rid, code: codes.data.recoveryCodes[0], useRecoveryCode: true, storeId: shop });
      const thief = { cookie: done.cookie, from: again.from };
      await enter(thief, shop);
      const answer = await ask(thief, 'PATCH', SECURITY, { requireSecureSignIn: false });
      ok(await ask(owner, 'GET', SECURITY));
      if (answer.status < 300) ok(await ask(owner, 'PATCH', SECURITY, { requireSecureSignIn: true }));
      assert.notEqual(answer.status, 200, 'the thief is in, and has switched the rule off');
    }
  });
  test('nor by turning the second step off and setting up another', async () => {
    const old = { ...owner };
    await pool.query('UPDATE sessions SET second_step = 0 WHERE user_id = (SELECT id FROM users WHERE email = ?)', [owner.email]);
    assert.equal((await ask(old, 'GET', READS)).reason, 'access.denied.secureSignInAgain');
    const off = await ask(old, 'POST', '/auth/mfa/disable', { password: PASSWORD });
    if (off.status === 200) await enrol(old);
    const inside = (await ask(old, 'GET', READS)).status;
    await ask(old, 'PATCH', SECURITY, { requireSecureSignIn: false });
    assert.notEqual(inside, 200, 'a new authenticator for the password alone');

    // The rule stood, so the owner takes it back for the tests that follow.
    await pool.query('UPDATE sessions SET second_step = 1 WHERE user_id = (SELECT id FROM users WHERE email = ?)', [owner.email]);
    ok(await setUp(owner, false));
  });
  test('a new phone needs the password and a code, whatever the session has shown', async () => {
    const person = await signUp('phone');
    const secret = await enrol(person);
    // This session gave a code itself, and is asked again. Five wrong tries are all there are.
    assert.equal((await ask(person, 'POST', '/auth/mfa/disable', { password: PASSWORD })).reason, 'state.code.rejected');
    assert.equal((await ask(person, 'POST', '/auth/mfa/recovery-codes', both('00000000', true))).reason, 'state.code.rejected');
    ok(await ask(person, 'GET', '/auth/me'));

    // Signed in without having shown one: a code does it here too, once.
    await pool.query('UPDATE sessions SET second_step = 0 WHERE user_id = (SELECT id FROM users WHERE email = ?)', [person.email]);
    const code = generateTotp(secret);
    const fresh = ok(await ask(person, 'POST', '/auth/mfa/recovery-codes', both(code))).data.recoveryCodes;
    assert.equal((await ask(person, 'POST', '/auth/mfa/disable', both(code))).reason, 'auth.error.codeUsed');
    assert.equal((await ask(person, 'POST', '/auth/mfa/disable', both(person.recovery[1], true))).reason, 'state.code.rejected', 'the old set');
    // The phone is gone: a recovery code, and the new one is set up.
    ok(await ask(person, 'POST', '/auth/mfa/disable', both(fresh[0], true)));
    await enrol(person);
    assert.equal(ok(await ask(person, 'GET', '/auth/me')).data.mfaEnabled, true);
  });

  test('somebody signed out of the organization on every device has to sign in again', async () => {
    const users = ok(await ask(owner, 'GET', '/auth/organization/users')).data;
    const { userId } = users.people.find((person) => person.email === clerk.email);
    const stolen = await signIn(clerk.email);
    // Parked in a store of its own, which costs a partner account and no right.
    const own = ok(await ask(stolen, 'POST', '/stores', { name: 'Park', handle: `park-${run}`, partnerId: await partnerOf(stolen, 'Park') })).data.id;
    ok(await enter(stolen, own));
    ok(await ask(owner, 'POST', `/auth/organization/members/${userId}/end-sessions`, {}));
    await enter(stolen, shop);
    assert.notEqual((await ask(stolen, 'GET', READS)).status, 200, 'the stolen session walked back in');
  });
  test('and only has to sign in: the other company’s store stays open to that session', async () => {
    const mate = await hire(owner, 'mate', [shop]);
    const other = await signIn(mate.email);
    const own = ok(await ask(other, 'POST', '/stores', { name: 'Side', handle: `side-${run}`, partnerId: await partnerOf(other, 'Side') })).data.id;
    ok(await enter(other, own));
    const { people } = ok(await ask(owner, 'GET', '/auth/organization/users')).data;
    const { userId } = people.find((person) => person.email === mate.email);
    // One that is on its way in at that very moment is out as well, whichever is first.
    const racing = await signIn(mate.email);
    ok(await enter(racing, own));
    await Promise.all([
      ask(owner, 'POST', `/auth/organization/members/${userId}/end-sessions`, {}),
      enter(racing, shop),
    ]);
    assert.notEqual((await ask(racing, 'GET', READS)).status, 200);

    ok(await ask(other, 'GET', READS));
    ok(await enter(other, shop));
    assert.equal((await ask(other, 'GET', READS)).reason, 'access.denied.signedOut');
    const { data } = ok(await ask(other, 'GET', '/auth/session'));
    assert.deepEqual([data.storeId, data.permissions, data.refused.reason], [null, [], 'access.denied.signedOut']);
    ok(await enter(other, own));
    ok(await ask(other, 'GET', READS));

    const again = await signIn(mate.email);
    ok(await enter(again, shop));
    ok(await ask(again, 'GET', READS));
  });

  test('a policy with a version that is no number is refused in words', async () => {
    const policy = { name: 'Office', addresses: [`${owner.from}/32`], appliesTo: 'people', enabled: false };
    const { data: { id } } = ok(await ask(owner, 'POST', POLICIES, policy));
    for (const version of ['x', null, {}, -1]) {
      const { status } = await ask(owner, 'PATCH', `${POLICIES}/${id}`, { ...policy, version });
      assert.ok(status < 500, `${JSON.stringify(version)} gave ${status}`);
    }
    ok(await ask(owner, 'DELETE', `${POLICIES}/${id}`));
  });
  test('two people cannot make more policies than there may be', async () => {
    const policy = (n) => ({ name: `P${n}`, addresses: [`${owner.from}/32`], appliesTo: 'people', enabled: false });
    for (let n = 0; n < 19; n += 1) ok(await ask(owner, 'POST', POLICIES, policy(n)));
    await Promise.all([1, 2, 3].map((n) => ask(owner, 'POST', POLICIES, policy(20 + n))));
    const { policies } = ok(await ask(owner, 'GET', POLICIES)).data;
    assert.ok(policies.length <= 20, String(policies.length));
  });
  /**
   * Each change of a rule waits for the organization with a connection in its
   * hand, and whoever is let in asks for a second one to look at the rights.
   * With as many waiting as the API has connections, nobody gets one.
   */
  test('does not stop the platform for the others by saving a few rules at once', async () => {
    const [attacker, bystander] = [await signUp('burst'), await signUp('bystander')];
    await openStore(attacker, 'Burst');
    await openStore(bystander, 'Bystander');
    const policy = (n) => ({ name: `B${n}`, addresses: [`${attacker.from}/32`], appliesTo: 'people', enabled: false });
    const burst = Array.from({ length: 15 }, (_, n) => ask({ ...attacker, once: true }, 'POST', POLICIES, policy(n)).catch(() => null));
    await new Promise((resolve) => setTimeout(resolve, 500));
    const from = Date.now();
    const seen = await ask(bystander, 'GET', '/auth/session');
    const waited = Date.now() - from;
    const answers = await Promise.all(burst);
    assert.ok(waited < 5_000, `somebody else waited ${waited} ms`);
    assert.ok(answers.every((answer) => answer?.status === 200), answers.map((answer) => answer?.status).join(' '));
  });

  test('whoever waits for an organization somebody else holds is told to try again, soon', async () => {
    const [{ id }] = await rows('SELECT organization_id AS id FROM stores WHERE id = ?', [shop]);
    const holder = await pool.getConnection();
    try {
      await holder.query('START TRANSACTION');
      await holder.query('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [id]);
      const from = Date.now();
      const policy = { name: 'Late', addresses: [`${owner.from}/32`], appliesTo: 'people', enabled: false };
      const answer = await ask(owner, 'POST', POLICIES, policy);
      assert.deepEqual([answer.status, answer.reason], [503, 'error.serverFailed']);
      assert.ok(Date.now() - from < 12_000, `answered after ${Date.now() - from} ms`);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    ok(await ask(owner, 'GET', POLICIES));
  });

  test('a session it refuses decides nothing about its people, partners and apps', async () => {
    const boss = await signUp('review');
    const store = await openStore(boss, 'Review');
    const old = await signIn(boss.email);
    ok(await enter(old, store));
    // As left by keeping an account that was never confirmed.
    await pool.query(
      "INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, status, disabled_reason) VALUES (UUID(), ?, UUID(), 'content.page.created', 'https://waiting.test/hook', 'x', 'paused', 'access-review')",
      [store],
    );
    const waiting = async (who) => ok(await ask(who, 'GET', '/auth/access-review')).data;
    const told = async (who) => ok(await ask(who, 'GET', '/auth/me')).data.accessToReview;
    const [entry] = await waiting(old);
    assert.deepEqual([entry.kind, entry.name, await told(old)], ['address', 'https://waiting.test/hook', true]);
    assert.ok(!('organizationId' in entry));

    await enrol(boss);
    ok(await setUp(boss, true));
    // From no store too: what is asked about is the organization, not where the session is.
    for (const at of [old, await parked(old)]) {
      assert.deepEqual([await waiting(at), await told(at)], [[], false]);
      for (const allow of [true, false]) {
        const tried = await ask(at, 'POST', '/auth/access-review', { ids: [entry.id], allow });
        assert.deepEqual([tried.status, tried.reason], [403, 'access.denied.secureSignInAgain']);
      }
    }
    assert.equal((await waiting(boss)).length, 1);
    assert.equal(ok(await ask(boss, 'POST', '/auth/access-review', { ids: [entry.id], allow: true })).data.decided, 1);
  });
  const parked = async (who) => {
    await pool.query('UPDATE sessions SET store_id = NULL, organization_id = NULL WHERE second_step = 0 AND user_id = (SELECT id FROM users WHERE email = ?)', [who.email]);
    return who;
  };
});
