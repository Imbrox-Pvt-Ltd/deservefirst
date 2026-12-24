/**
 * apps/api · tests/devices.e2e.test.mjs
 * Where somebody is signed in, signing those places out, and a new password
 * while signed in, also when several of these arrive at the same moment.
 *
 * Over HTTP, and in each database for the statements themselves.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import { appsManifest } from '../dist/apps/apps.manifest.js';
import { authManifest } from '../dist/auth/auth.manifest.js';
import { generateTotp } from '../dist/auth/domain/mfa.js';
import { SqlDeviceRecords } from '../dist/auth/infrastructure/device.repository.js';
import { SqlSessionRepository } from '../dist/auth/infrastructure/session.repository.js';
import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { buildEntityDdl } from '../dist/core/database/schema-builder.js';
import { actingAs, LastingAccess } from '../dist/core/lasting-access/index.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { withCredential } from '../dist/core/tenant-context/index.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { PASSWORD } from './people.mjs';
import { psqlPool } from './psql-sessions.mjs';
import { skipNote, worktreeDatabase } from './stack.mjs';

const NEXT = 'another-quite-fine-passphrase';
const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('devices', OWN_API_NEEDS));

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1';
const LAPTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';
const run = Date.now().toString(36);
const all = (count, make) => Promise.all(Array.from({ length: count }, (_, index) => make(index)));

describe('devices and a new password', { skip: SKIP, concurrency: 1, timeout: 900_000 }, () => {
  let api;
  let pool;
  let operator;
  let visitor = 0;

  /** Every request from an address of its own: the limits per address are not what is tested. */
  const ask = async (cookie, method, path, body, agent = LAPTOP) => {
    visitor += 1;
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method,
      headers: {
        'user-agent': agent,
        ...(path.startsWith('/dev/') ? {} : { 'x-forwarded-for': `10.${(visitor >> 16) & 255}.${(visitor >> 8) & 255}.${visitor & 255}` }),
        ...(cookie ? { cookie } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const { data, errors } = await response.json();
    return {
      status: response.status, data, errors, reason: errors?.[0]?.reason,
      cookie: /df_session=[^;]+/.exec(response.headers.get('set-cookie') ?? '')?.[0],
    };
  };
  const post = (path, body, cookie = null, agent) => ask(cookie, 'POST', path, body, agent);
  const rows = async (sql, values = []) => (await pool.query(sql, values))[0];
  const ok = (answer) => {
    assert.ok(answer.status < 300, JSON.stringify(answer));
    return answer;
  };

  const signUp = async (name) => {
    const email = `${name}-${run}@device.test`;
    const { data } = ok(await post('/auth/login', { email }));
    const { cookie } = ok(await post('/auth/login', { rid: data.rid, newPassword: PASSWORD }));
    const { data: me } = ok(await ask(cookie, 'GET', '/auth/me'));
    return { email, cookie, id: me.id };
  };
  const signIn = async (person, { password = PASSWORD, agent } = {}) =>
    (await post('/auth/login', { email: person.email, password }, null, agent)).cookie;
  const isIn = async (cookie) => (await ask(cookie, 'GET', '/auth/me')).status === 200;
  const devices = async (cookie) => ok(await ask(cookie, 'GET', '/auth/sessions')).data;
  const change = (cookie, next = NEXT, current = PASSWORD) =>
    post('/auth/me/password', { currentPassword: current, newPassword: next }, cookie);
  const sessionIds = async (person) =>
    (await rows('SELECT id, refresh_token_hash AS hash FROM sessions WHERE user_id = ?', [person.id])).flatMap((row) => [row.id, row.hash]);
  const until = async (what, found) => {
    for (const end = Date.now() + 15_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 80))) {
      const it = await found();
      if (it) return it;
    }
    return assert.fail(`never happened: ${what}`);
  };
  const letters = async (person, what) => {
    const { data } = ok(await ask(operator, 'GET', '/dev/mail?limit=100'));
    return data.messages.map((entry) => JSON.stringify(entry)).filter((text) => text.includes(person.email) && text.includes(what));
  };
  const resetToken = async (person) => {
    ok(await post('/auth/forgot-password', { email: person.email }));
    const [letter] = await until('a reset letter', async () => {
      const found = await letters(person, '/reset-password?token=');
      return found.length > 0 && found;
    });
    return /token=([A-Za-z0-9_-]+)/.exec(letter)[1];
  };

  before(async () => {
    api = await startOwnApi('_devices', { MAIL_TRANSPORT: 'memory', TRUSTED_PROXIES: '127.0.0.1' });
    pool = await createMysqlPool(api.database);
    operator = ok(await post('/auth/login', { email: 'dev@acme.test', password: PASSWORD })).cookie;
    ok(await post('/auth/switch-store', { storeId: 'seed-store-us' }, operator));
  });
  after(async () => {
    await pool?.end();
    await api?.stop();
  });

  test('the list has a person’s own devices, by name, and nothing that opens a session', async () => {
    const person = await signUp('list');
    const phone = await signIn(person, { agent: PHONE });
    await signUp('list-somebody-else');
    // One that ran out, and one that signed out.
    await signIn(person, { agent: 'gone' });
    await rows("UPDATE sessions SET expires_at = ? WHERE user_id = ? AND user_agent = 'gone'", [new Date(Date.now() - 1000), person.id]);
    ok(await post('/auth/logout', {}, await signIn(person)));

    const list = await devices(phone);
    assert.deepEqual(
      list.map(({ browser, system, current }) => ({ browser, system, current })).sort((a) => (a.current ? -1 : 1)),
      [{ browser: 'Safari', system: 'iOS', current: true }, { browser: 'Chrome', system: 'macOS', current: false }],
    );
    for (const one of list) {
      assert.deepEqual(Object.keys(one).sort(), ['browser', 'createdAt', 'current', 'id', 'lastSeenAt', 'system']);
      assert.ok(!Number.isNaN(Date.parse(one.createdAt)) && !Number.isNaN(Date.parse(one.lastSeenAt)));
      assert.equal(await isIn(`df_session=${one.id}`), false, 'the id is no session');
    }
    const text = JSON.stringify(list);
    for (const secret of await sessionIds(person)) assert.ok(!text.includes(secret), 'a session or its hash is shown');
    assert.equal((await ask(null, 'GET', '/auth/sessions')).status, 401);
  });

  test('"last seen" moves on when the device is used', async () => {
    const person = await signUp('seen');
    await rows('UPDATE sessions SET last_seen_at = ? WHERE user_id = ?', [new Date(Date.now() - 86_400_000), person.id]);
    await devices(person.cookie);
    const [one] = await devices(person.cookie);
    assert.ok(Date.now() - Date.parse(one.lastSeenAt) < 60_000, one.lastSeenAt);
  });

  test('one device is signed out at once; somebody else’s is the same answer as none', async () => {
    const person = await signUp('one');
    const [phone, other] = [await signIn(person, { agent: PHONE }), await signIn(person)];
    const phoneId = (await devices(person.cookie)).find(({ system }) => system === 'iOS').id;
    const end = (id, cookie = person.cookie) => post(`/auth/sessions/${id}/revoke`, {}, cookie);

    const stranger = await signUp('one-stranger');
    const [theirs, unknown] = [await end(phoneId, stranger.cookie), await end('0'.repeat(32), stranger.cookie)];
    assert.equal(theirs.status, 404);
    assert.equal(theirs.reason, 'security.error.deviceGone');
    assert.deepEqual(theirs, unknown);
    assert.equal(await isIn(phone), true);
    // The id the database has is not one either.
    assert.equal((await end((await sessionIds(person))[0])).status, 404);

    const twice = await all(2, () => end(phoneId));
    assert.deepEqual(twice.map(({ status }) => status).sort(), [200, 404]);
    assert.equal(await isIn(phone), false);
    assert.equal(await isIn(other), true);

    const mine = (await devices(person.cookie)).find(({ current }) => current).id;
    assert.equal((await end(mine)).reason, 'security.error.thisDevice');
    assert.equal(await isIn(person.cookie), true);
  });

  test('all others: sessions, half-way sign-ins and apps acting as the person', async () => {
    const person = await signUp('others');
    const others = [await signIn(person), await signIn(person)];
    const stranger = await signUp('others-stranger');
    const { data: begun } = ok(await post('/auth/login', { email: person.email }));
    const tokens = [randomUUID(), randomUUID()];
    // One acts as the person, for a day; the other is the store's.
    for (const [index, id] of tokens.entries()) {
      await rows(
        `INSERT INTO app_tokens (id, handle, app_id, store_id, token_type, user_id, token_hash, version)
         VALUES (?, ?, 'an-app', 'seed-store-us', ?, ?, ?, 1)`,
        [id, id, index === 0 ? 'online' : 'offline', index === 0 ? person.id : null, id],
      );
    }
    const answer = ok(await post('/auth/sessions/revoke-others', {}, person.cookie));
    assert.deepEqual(answer.data, { revoked: 2 });
    for (const cookie of others) assert.equal(await isIn(cookie), false);
    assert.equal(await isIn(person.cookie), true);
    assert.equal(await isIn(stranger.cookie), true);
    const late = await post('/auth/login', { rid: begun.rid, email: person.email, password: PASSWORD });
    assert.equal(late.cookie, undefined, 'a sign-in begun before does not finish');
    const ended = await rows('SELECT id FROM app_tokens WHERE id IN (?, ?) AND revoked_at IS NOT NULL', tokens);
    assert.deepEqual(ended.map(({ id }) => id), [tokens[0]]);
  });

  test('whatever ends every session ends the apps acting as the person with them, or neither', async () => {
    const [{ organization }] = await rows("SELECT organization_id AS organization FROM stores WHERE id = 'seed-store-us'");
    const platform = await signIn({ email: 'operator@deservefirst.test' });
    const ways = {
      reset: async (person) => {
        const token = await resetToken(person);
        return () => post('/auth/reset-password', { token, password: NEXT });
      },
      suspension: async (person) => () =>
        post(`/platform/users/${person.id}/suspension`, { suspend: true, reason: 'Account takeover.' }, platform),
      'leaving the staff': async (person) => {
        const id = randomUUID();
        await rows(
          `INSERT INTO memberships (id, handle, user_id, organization_id, store_id, status, version)
           VALUES (?, ?, ?, ?, 'seed-store-us', 'active', 1)`, [id, id, person.id, organization],
        );
        return () => post(`/auth/organization/members/${person.id}/remove`, {}, operator);
      },
    };
    for (const [way, prepare] of Object.entries(ways)) {
      const person = await signUp(`apps-${way.replaceAll(' ', '-')}`);
      // Confirmed: an unconfirmed account is closed as a whole.
      await rows('UPDATE users SET email_verified_at = ? WHERE id = ?', [new Date(), person.id]);
      const act = await prepare(person);
      const [online, offline, code] = [randomUUID(), randomUUID(), randomUUID()];
      for (const [id, type, user] of [[online, 'online', person.id], [offline, 'offline', null]]) {
        await rows(
          `INSERT INTO app_tokens (id, handle, app_id, store_id, token_type, user_id, token_hash, version)
           VALUES (?, ?, 'an-app', 'seed-store-us', ?, ?, ?, 1)`, [id, id, type, user, id],
        );
      }
      await rows(
        `INSERT INTO app_authorization_codes (id, handle, code, app_id, store_id, user_id, redirect_uri, token_type, expires_at, version)
         VALUES (?, ?, ?, 'an-app', 'seed-store-us', ?, 'https://app.test', 'online', ?, 1)`,
        [code, code, code, person.id, new Date(Date.now() + 60_000)],
      );
      const open = async () => {
        const [[sessions], tokens, codes] = await Promise.all([
          rows('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND revoked_at IS NULL', [person.id]),
          rows('SELECT id FROM app_tokens WHERE id IN (?, ?) AND revoked_at IS NULL', [online, offline]),
          rows('SELECT id FROM app_authorization_codes WHERE id = ? AND used_at IS NULL', [code]),
        ]);
        return { sessions: Number(sessions.n), tokens: tokens.map(({ id }) => id).sort(), codes: codes.length };
      };
      const before = { sessions: 1, tokens: [online, offline].sort(), codes: 1 };
      assert.deepEqual(await open(), before, way);

      // Somebody has the token's row. The request waits for it, or gives up and
      // undoes itself; either way nothing may have ended without the token.
      const holder = await pool.getConnection();
      let answer = null;
      let acting;
      try {
        await holder.query('START TRANSACTION');
        await holder.query('UPDATE app_tokens SET version = version + 1 WHERE id = ?', [online]);
        acting = act().then((it) => (answer = it));
        await until(`${way} reaches the tokens`, async () => answer !== null || (await rows(
          `SELECT ID FROM information_schema.PROCESSLIST WHERE DB = ? AND ID <> CONNECTION_ID()
             AND COMMAND IN ('Query','Execute') AND INFO LIKE 'UPDATE%app_tokens%'`,
          [new URL(api.database).pathname.slice(1)],
        )).length > 0);
        assert.ok(answer === null || answer.status === 503, JSON.stringify(answer));
        assert.deepEqual(await open(), before, `${way}: in one transaction`);
        await holder.query('COMMIT');
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
      // "Try again in a moment" is true: a reset link is not used up by it.
      ok((await acting).status === 503 ? await act() : answer);
      assert.deepEqual(await open(), { sessions: 0, tokens: [offline], codes: 0 }, way);
    }
  });

  test('a new password ends the others and the old cookie, and this device goes on', async () => {
    const person = await signUp('change');
    await rows("UPDATE users SET locale = 'fr-FR', email_verified_at = ? WHERE id = ?", [new Date(), person.id]);
    const other = await signIn(person);
    const { data: begun } = ok(await post('/auth/mfa/begin', {}, person.cookie));
    ok(await post('/auth/mfa/confirm', { code: generateTotp(begun.secret) }, person.cookie));
    const token = await resetToken(person);
    await rows('UPDATE users SET mfa_wrong_codes = 13, mfa_wrong_at = ? WHERE id = ?', [new Date(), person.id]);

    const answer = ok(await change(person.cookie));
    assert.deepEqual(answer.data, { revoked: 1 });
    assert.ok(answer.cookie && answer.cookie !== person.cookie);
    assert.equal(await isIn(other), false);
    assert.equal(await isIn(person.cookie), false, 'a copy of the old cookie is worth nothing');
    assert.equal(await isIn(answer.cookie), true);
    assert.equal((await devices(answer.cookie)).length, 1);

    assert.equal((await post('/auth/login', { email: person.email, password: PASSWORD })).reason, 'auth.error.credentials');
    assert.equal(ok(await post('/auth/login', { email: person.email, password: NEXT })).data.step, 'mfa', 'two-step stays on');
    assert.ok((await post('/auth/reset-password', { token, password: 'a-stranger-had-this-letter' })).status >= 400);
    const [row] = await rows('SELECT mfa_wrong_codes AS wrong, mfa_wrong_at AS at FROM users WHERE id = ?', [person.id]);
    assert.equal(row.wrong, 13);
    assert.ok(Date.now() - new Date(row.at).getTime() > 3_600_000, 'the pause ends as after a reset');

    const told = await until('the letter', async () => {
      const found = await letters(person, 'password-changed');
      return found.length > 0 && found;
    });
    assert.equal(told.length, 1);
    assert.match(told[0], /a été modifié/);
  });

  test('the usual rules, said before a try is spent; an address stays unconfirmed', async () => {
    const person = await signUp('rules');
    for (const [next, reason] of [
      ['short', 'password.error.tooShort'], ['password1234', 'password.error.common'],
      ['x'.repeat(201), 'password.error.tooLong'], [person.email, 'password.error.email'],
      ['short', 'password.error.tooShort'], ['short', 'password.error.tooShort'],
    ]) {
      const refused = await change(person.cookie, next);
      assert.equal(refused.status, 422);
      assert.equal(refused.reason, reason);
      assert.equal(refused.errors[0].pointer, 'newPassword');
    }
    const wrong = await change(person.cookie, NEXT, 'not my password');
    assert.equal(wrong.reason, 'security.error.password');
    assert.equal(wrong.errors[0].pointer, 'currentPassword');
    const { cookie } = ok(await change(person.cookie));
    assert.equal(ok(await ask(cookie, 'GET', '/auth/me')).data.emailVerified, false);
  });

  test('an account without a password is told how to get one', async () => {
    const person = await signUp('none');
    await rows('UPDATE users SET password_hash = NULL WHERE id = ?', [person.id]);
    assert.equal((await change(person.cookie, NEXT, '')).reason, 'security.error.noPassword');
    assert.equal(await isIn(person.cookie), true);
  });

  test('a stolen session gets five tries, at once or not, and cannot keep the owner out', async () => {
    const owner = await signUp('stolen');
    await rows('UPDATE users SET email_verified_at = ? WHERE id = ?', [new Date(), owner.id]);
    const thief = await signIn(owner);
    const answers = await all(40, (n) => change(thief, NEXT, `guess number ${n}`));
    assert.equal(answers.filter(({ reason }) => reason === 'security.error.password').length, 5);
    assert.equal(answers.filter(({ status }) => status === 429).length, 35);
    assert.equal((await post('/auth/mfa/recovery-codes', { password: 'guess' }, thief)).status, 429, 'the same count');
    // The owner: ends the thief without a password, or sets another by letter.
    ok(await post('/auth/sessions/revoke-others', {}, owner.cookie));
    assert.equal(await isIn(thief), false);
    ok(await post('/auth/reset-password', { token: await resetToken(owner), password: NEXT }));
    assert.ok(await signIn(owner, { password: NEXT }));
  });

  test('two changes at once: one counts, and its password is the one that works', async () => {
    for (let round = 0; round < 6; round += 1) {
      const person = await signUp(`two-${round}`);
      // Every second round both come from the same browser.
      const other = round % 2 === 0 ? await signIn(person) : person.cookie;
      const nexts = ['the-first-new-passphrase', 'the-second-new-passphrase'];
      const answers = await Promise.all([change(person.cookie, nexts[0]), change(other, nexts[1])]);
      const won = answers.findIndex(({ status }) => status === 200);
      assert.equal(answers.filter(({ status }) => status === 200).length, 1, JSON.stringify(answers));
      assert.ok([401, 422].includes(answers[1 - won].status), JSON.stringify(answers[1 - won]));
      assert.ok(await signIn(person, { password: nexts[won] }));
      assert.equal(await signIn(person, { password: nexts[1 - won] }), undefined);
      assert.equal(await isIn(answers[won].cookie), true);
    }
  });

  /** Holds the person's row until each has arrived there and waits, seen at two askings. */
  const whileHeld = async (person, starts) => {
    const holder = await pool.getConnection();
    const running = [];
    try {
      await holder.query('START TRANSACTION');
      await holder.query('UPDATE users SET updated_at = updated_at WHERE id = ?', [person.id]);
      const name = new URL(api.database).pathname.slice(1);
      for (const start of starts) {
        running.push(start());
        let earlier = [];
        await until(`${running.length} wait`, async () => {
          const now = (await rows(
            "SELECT ID AS id, INFO AS said FROM information_schema.PROCESSLIST WHERE DB = ? AND COMMAND IN ('Query','Execute') AND ID <> CONNECTION_ID()", [name],
          )).map((row) => `${row.id} ${row.said}`);
          const still = now.filter((one) => earlier.includes(one));
          earlier = now;
          return still.length === running.length;
        });
      }
      await holder.query('COMMIT');
    } finally {
      holder.release();
    }
    return Promise.all(running);
  };

  test('a session ended while its request waits writes nothing any more', async () => {
    for (const late of [
      (cookie) => change(cookie, 'chosen-by-the-thief-here'),
      (cookie) => post('/auth/sessions/revoke-others', {}, cookie),
    ]) {
      const owner = await signUp(`late-${visitor}`);
      const thief = await signIn(owner);
      const [ended, refused] = await whileHeld(owner, [
        () => post('/auth/sessions/revoke-others', {}, owner.cookie),
        () => late(thief),
      ]);
      assert.equal(ended.status, 200);
      assert.equal(refused.status, 401, JSON.stringify(refused));
      assert.equal(refused.cookie, undefined);
      assert.equal(await isIn(owner.cookie), true);
      assert.ok(await signIn(owner), 'the password is the owner’s still');
    }
  });

  test('a new password and "all others" at once leave no session of the other side', async () => {
    const owner = await signUp('order');
    const thief = await signIn(owner);
    const [changed, refused] = await whileHeld(owner, [
      () => change(owner.cookie),
      () => post('/auth/sessions/revoke-others', {}, thief),
    ]);
    assert.equal(changed.status, 200);
    assert.equal(refused.status, 401);
    assert.equal(await isIn(changed.cookie), true);
    assert.equal(await isIn(thief), false);
  });
});

const TABLES = ['users', 'sessions', 'login_flows', 'verification_tokens', 'app_tokens', 'app_authorization_codes'];
const engines = {
  async mysql() {
    if (SKIP) return null;
    const pool = await createMysqlPool(await worktreeDatabase('_devices_sql'));
    return { dialect: mysqlDialect, executor: new MysqlExecutor({ pool }), end: () => pool.end() };
  },
  async postgres() {
    const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
    if (!database) return console.log(skipNote('Postgres database', 'DF_TEST_PG_DATABASE'));
    const schema = 'account_devices';
    const pool = psqlPool(database, schema);
    await pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema};`);
    for (const manifest of [authManifest, appsManifest]) {
      for (const entity of manifest.entities.filter(({ tableName }) => TABLES.includes(tableName))) {
        const resource = manifest.resources?.find((candidate) => candidate.entity === entity.name) ?? { fields: [] };
        await pool.raw(`${buildEntityDdl(postgresDialect, entity, resource).createTable};`);
      }
    }
    return {
      dialect: postgresDialect, executor: pool,
      end: async () => {
        await pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`);
        pool.end();
      },
    };
  },
};

for (const [name, open] of Object.entries(engines)) {
  test(`${name}: ending sessions and setting a password`, { timeout: 120_000 }, async (t) => {
    const db = await open();
    if (!db) return t.skip();
    try {
      const query = new Query(db.executor, db.dialect, { storeScopedTables: [] });
      const sessions = new SqlSessionRepository(query);
      const records = new SqlDeviceRecords(new LastingAccess(query), sessions);
      const userId = randomUUID();
      const as = (sessionId, work) =>
        actingAs(withCredential({ actorType: 'user', accessType: 'member', userId }, { sessionId }), work)
          .then((value) => ({ value }), (error) => ({ refused: error.status ?? error }));
      const table = (which) => query.table(which, { scope: 'none' });
      const ends = new Date(Date.now() + 3_600_000);
      const addSession = async () => {
        const id = randomUUID();
        await table('sessions').insert([{ id, handle: id, user_id: userId, refresh_token_hash: id, device_label: 'x', last_seen_at: new Date(), expires_at: ends, version: 1 }]);
        return id;
      };
      await table('users').insert([{ id: userId, handle: userId, email: `${userId}@device.test`, status: 'active', mfa_enabled: false, password_hash: 'old', version: 1 }]);
      await table('app_tokens').insert([{ id: userId, handle: userId, app_id: 'a', store_id: 's', token_type: 'online', user_id: userId, token_hash: userId, version: 1 }]);
      const [mine, one, two] = [await addSession(), await addSession(), await addSession()];

      assert.deepEqual((await all(3, () => as(mine, () => records.end(userId, one, new Date())))).map(({ value }) => value).sort(), [false, false, true]);
      assert.notEqual((await table('app_tokens').where('id', userId).first()).revoked_at, null);
      assert.deepEqual(await as(one, () => records.endOthers(userId, one, new Date())), { refused: 401 });

      const newId = (from) => `${from.slice(0, 30)}-new`;
      const set = (from, hash) => as(from, () => records.setPassword({
        userId, passwordHash: hash, at: new Date(), session: { id: from, newId: newId(from), refreshTokenHash: hash },
      }));
      const both = await Promise.all([set(mine, 'by-mine'), set(two, 'by-two')]);
      const won = both.findIndex(({ value }) => value);
      assert.deepEqual(both[1 - won], { refused: 401 });
      assert.equal(both[won].value.revoked, 1);
      assert.ok(Math.abs(both[won].value.expiresAt - ends) < 1000, 'it ends when it would have');
      assert.equal((await table('users').where('id', userId).first()).password_hash, ['by-mine', 'by-two'][won]);
      const left = await sessions.listForUser(userId);
      assert.deepEqual(left.map(({ id }) => id), [newId([mine, two][won])]);
      assert.equal(await sessions.findById([mine, two][won]), null, 'the old id is gone');
    } finally {
      await db.end();
    }
  });
}
