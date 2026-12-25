/**
 * apps/api · tests/used-once.e2e.test.mjs
 * What works once: a code, a mailed link, a sign-in left half way, an app's
 * authorisation code. Asked for several times at the same moment, it is given
 * to one.
 *
 * Over HTTP and many times over. Each of these was refused the second time
 * when the second time came later, which is why nothing had noticed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import { generateTotp } from '../dist/auth/domain/mfa.js';
import { SqlLoginFlowRepository, SqlSessionRepository } from '../dist/auth/infrastructure/session.repository.js';
import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { PASSWORD } from './people.mjs';
import { skipNote } from './stack.mjs';

/** Of each race. More by hand: DF_RACE_ROUNDS=50. */
const ROUNDS = Number(process.env.DF_RACE_ROUNDS || 10);
const US = 'seed-store-us';
const THEIRS = 'seed-store-in';
const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('used once', OWN_API_NEEDS));

const times = (count, make) => Promise.all(Array.from({ length: count }, (_, index) => make(index)));
const rounds = async (body) => {
  for (let round = 1; round <= ROUNDS; round += 1) await body(`round ${round}`);
};
const run = Date.now().toString(36);

describe('used once', { skip: SKIP, concurrency: 1, timeout: 1_500_000 }, () => {
  let api;
  let pool;
  let owner;
  let visitor = 0;

  /**
   * Every request from an address of its own: this is not about the guessing
   * limit. Except the mailbox, which answers only the machine it runs on.
   */
  const ask = async (cookie, method, path, body) => {
    visitor += 1;
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method,
      headers: {
        ...(path.startsWith('/dev/')
          ? {}
          : { 'x-forwarded-for': `10.${(visitor >> 16) & 255}.${(visitor >> 8) & 255}.${visitor & 255}` }),
        ...(cookie ? { cookie } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const { data, errors, ...rest } = await response.json();
    return {
      status: response.status, data, rest, reason: errors?.[0]?.reason,
      cookie: /df_session=[^;]+/.exec(response.headers.get('set-cookie') ?? '')?.[0],
    };
  };
  const post = (path, body, cookie = null) => ask(cookie, 'POST', path, body);
  const rows = async (sql, values = []) => (await pool.query(sql, values))[0];
  const ok = (answer) => {
    assert.ok(answer.status < 300, JSON.stringify(answer));
    return answer;
  };
  const statuses = (answers) => answers.map((answer) => answer.status).sort();
  const signedIn = (answers) => answers.filter((answer) => answer.cookie).length;

  const signUp = async (name) => {
    const email = `${name}-${run}@builder.test`;
    const { data } = ok(await post('/auth/login', { email }));
    const { cookie } = ok(await post('/auth/login', { rid: data.rid, newPassword: PASSWORD }));
    const { data: me } = ok(await ask(cookie, 'GET', '/auth/me'));
    return { email, cookie, id: me.id };
  };
  /** Two-step from the beginning, and a code that has not been used yet. */
  const enrol = async (person) => {
    const { data } = ok(await post('/auth/mfa/begin', {}, person.cookie));
    const used = generateTotp(data.secret);
    const on = ok(await post('/auth/mfa/confirm', { code: used }, person.cookie));
    person.recovery = on.data.recoveryCodes;
    return { used, next: generateTotp(data.secret, Date.now() + 30_000), recovery: on.data.recoveryCodes };
  };
  const off = async (person) =>
    ok(await post('/auth/mfa/disable', { password: PASSWORD, code: person.recovery.at(-1), useRecoveryCode: true }, person.cookie));
  /** The password given, the code not yet. */
  const parked = async (person) => {
    const { data } = ok(await post('/auth/login', { email: person.email, password: PASSWORD }));
    assert.equal(data.step, 'mfa');
    return data.rid;
  };
  const sessionsOf = async (person) =>
    Number((await rows('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', [person.id]))[0].n);
  const codesLeft = async (person) => {
    const [row] = await rows('SELECT recovery_code_hashes AS codes FROM users WHERE id = ?', [person.id]);
    return (typeof row.codes === 'string' ? JSON.parse(row.codes) : row.codes).length;
  };
  const opened = new Set();
  /** The link in a letter not read before. It may be sent after the answer. */
  const tokenTo = async (email, path) => {
    for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((resolve) => setTimeout(resolve, 100))) {
      const { data } = ok(await ask(owner, 'GET', '/dev/mail?limit=100'));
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

  before(async () => {
    api = await startOwnApi('_once', { MAIL_TRANSPORT: 'memory', TRUSTED_PROXIES: '127.0.0.1' });
    pool = await createMysqlPool(api.database);
    owner = ok(await post('/auth/login', { email: 'dev@acme.test', password: PASSWORD })).cookie;
    ok(await post('/auth/switch-store', { storeId: US }, owner));
  });
  after(async () => {
    await pool?.end();
    await api?.stop();
  });

  // ------------------------------------------------------- authenticator codes

  test('an authenticator code opens one session, also in two sign-ins at once', async () => {
    const person = await signUp('code');
    await rounds(async (round) => {
      const { used, next } = await enrol(person);
      const flows = [await parked(person), await parked(person), await parked(person)];
      const before = await sessionsOf(person);

      const early = await post('/auth/login', { rid: flows[2], code: used });
      assert.deepEqual([early.status, early.reason], [401, 'auth.error.codeUsed'], `${round}: the code of the set-up`);

      const answers = await times(2, (n) => post('/auth/login', { rid: flows[n], code: next }));
      assert.equal(signedIn(answers), 1, `${round}: ${JSON.stringify(answers)}`);

      const later = await post('/auth/login', { rid: flows[2], code: next });
      assert.deepEqual([later.status, later.reason], [401, 'auth.error.codeUsed'], round);
      assert.equal(await sessionsOf(person), before + 1, round);
      await off(person);
    });
  });

  test('one sign-in answered twice at once opens one session', async () => {
    const person = await signUp('double');
    await rounds(async (round) => {
      const { next } = await enrol(person);
      const rid = await parked(person);
      const before = await sessionsOf(person);
      const answers = await times(3, () => post('/auth/login', { rid, code: next }));
      assert.equal(signedIn(answers), 1, `${round}: ${JSON.stringify(answers)}`);
      assert.equal(await sessionsOf(person), before + 1, round);
      await off(person);
    });
  });

  test('two-step turned off and on starts afresh', async () => {
    const person = await signUp('afresh');
    const lastStep = async () => (await rows('SELECT mfa_last_step AS step FROM users WHERE id = ?', [person.id]))[0].step;
    const first = await enrol(person);
    ok(await post('/auth/login', { rid: await parked(person), code: first.next }));
    const reached = await lastStep();
    await off(person);
    assert.deepEqual([await lastStep(), await codesLeft(person)], [null, 0]);
    // The code just used was the next one. With the step kept, the ordinary
    // code of a new set-up would come too early.
    const second = await enrol(person);
    assert.ok((await lastStep()) <= reached);
    assert.ok((await post('/auth/login', { rid: await parked(person), code: second.next })).cookie);
  });

  test('two-step confirmed twice at once gives one set of codes, and it works', async () => {
    const person = await signUp('confirm');
    await rounds(async (round) => {
      const { data } = ok(await post('/auth/mfa/begin', {}, person.cookie));
      const code = generateTotp(data.secret);
      const answers = await times(3, () => post('/auth/mfa/confirm', { code }, person.cookie));
      assert.deepEqual(statuses(answers), [200, 400, 400], `${round}: ${JSON.stringify(answers)}`);
      person.recovery = answers.find((answer) => answer.status === 200).data.recoveryCodes;
      const [recovery] = person.recovery;
      const entered = await post('/auth/login', { rid: await parked(person), code: recovery, useRecoveryCode: true });
      assert.ok(entered.cookie, `${round}: ${JSON.stringify(entered)}`);
      await off(person);
    });
  });

  // ------------------------------------------------------------ recovery codes

  test('recovery codes used at once are gone, exactly those that opened a session', async () => {
    const person = await signUp('recovery');
    let { recovery } = await enrol(person);
    const use = (rid, code) => post('/auth/login', { rid, code, useRecoveryCode: true });

    await rounds(async (round) => {
      const [first, second, third] = recovery;
      const flows = await times(2, () => parked(person));

      const different = await Promise.all([use(flows[0], first), use(flows[1], second)]);
      assert.equal(signedIn(different), 2, `${round}: ${JSON.stringify(different)}`);
      assert.equal(await codesLeft(person), recovery.length - 2, `${round}: both are spent`);
      for (const code of [first, second]) {
        assert.equal((await use(await parked(person), code)).cookie, undefined, `${round}: used again`);
      }

      const again = await times(4, () => parked(person));
      const same = await times(4, (n) => use(again[n], third));
      assert.equal(signedIn(same), 1, `${round}: one code in four sign-ins, ${JSON.stringify(same)}`);

      const rid = await parked(person);
      const oneFlow = await Promise.all([use(rid, recovery[3]), use(rid, recovery[4])]);
      assert.equal(signedIn(oneFlow), 1, `${round}: two codes for one sign-in, ${JSON.stringify(oneFlow)}`);
      assert.equal(await codesLeft(person), recovery.length - 4, `${round}: the one that opened nothing is kept`);

      // A new set replaces the old one, whoever is using a code meanwhile.
      const waiting = await parked(person);
      const [, renewed] = await Promise.all([
        use(waiting, recovery[5]),
        post('/auth/mfa/recovery-codes', { password: PASSWORD, code: recovery[6], useRecoveryCode: true }, person.cookie),
      ]);
      recovery = ok(renewed).data.recoveryCodes;
      assert.equal(await codesLeft(person), recovery.length, `${round}: the new set is whole`);
    });
  });

  // -------------------------------------------------------- half-way sign-ins

  test('one sign-in gets one session for one password', async () => {
    const person = await signUp('halfway');
    await rounds(async (round) => {
      const { data } = ok(await post('/auth/login', { email: person.email }));
      const before = await sessionsOf(person);
      const answers = await times(4, () => post('/auth/login', { rid: data.rid, email: person.email, password: PASSWORD }));
      assert.equal(signedIn(answers), 1, `${round}: ${JSON.stringify(answers)}`);
      assert.equal(await sessionsOf(person), before + 1, round);
    });
  });

  test('one sign-in answers about one address', async () => {
    await rounds(async (round) => {
      const { data } = ok(await post('/auth/login', {}));
      const answers = await times(4, (n) => post('/auth/login', { rid: data.rid, email: `who-${n}-${run}@builder.test` }));
      assert.deepEqual(statuses(answers), [200, 400, 400, 400], `${round}: ${JSON.stringify(answers)}`);
    });
  });

  test('a sign-in ended or guessed out since it was read does not move on', async () => {
    const query = new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
    const flows = new SqlLoginFlowRepository(query);
    const rid = `once-${run}`;
    const at = new Date(Date.now() + 60_000);
    await flows.create({ rid, step: 'mfa', intent: 'store', email: null, userId: 'u', returnPath: null, attempts: 0, startedAt: at, expiresAt: at });
    const read = await flows.find(rid);

    await pool.query('UPDATE login_flows SET expires_at = ? WHERE id = ?', [new Date(at.getTime() - 1), rid]);
    assert.equal(await flows.advance(read, { ...read, step: 'store-select' }), false, 'ended');
    const second = await flows.find(rid);
    for (let n = 0; n < 5; n += 1) assert.equal(await flows.takeAttempt(second), true);
    assert.equal(await flows.takeAttempt(second), false, 'there is no sixth');
    assert.equal(await flows.advance(second, { ...second, step: 'store-select' }), false, 'guessed out');
    assert.equal((await flows.find(rid)).step, 'mfa');
  });

  test('a refresh token is exchanged once', async () => {
    const person = await signUp('refresh');
    const sessions = new SqlSessionRepository(new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] }));
    const [{ id }] = await rows('SELECT id FROM sessions WHERE user_id = ?', [person.id]);
    await rounds(async (round) => {
      const held = (await sessions.findById(id)).refreshTokenHash;
      const won = await times(3, () => sessions.rotate(id, held, randomUUID(), new Date(Date.now() + 60_000)));
      assert.equal(won.filter(Boolean).length, 1, round);
    });
  });

  // -------------------------------------------------------------- mailed links

  /** Somebody new each round: one address is not sent letters without end. */
  const nameOf = (what, round) => `${what}-${round.replace(' ', '-')}`;

  test('a confirmation link confirms once', async () => {
    await rounds(async (round) => {
      const person = await signUp(nameOf('confirmation', round));
      const token = await tokenTo(person.email, '/verify-email');
      const answers = await times(5, () => post('/auth/verify-email', { token }, person.cookie));
      assert.deepEqual(statuses(answers), [200, 400, 400, 400, 400], round);
      assert.equal(answers.find((answer) => answer.status === 400).reason, 'auth.link.used');
    });
  });

  test('a reset link sets one password', async () => {
    await rounds(async (round) => {
      const person = await signUp(nameOf('reset', round));
      ok(await post('/auth/verify-email', { token: await tokenTo(person.email, '/verify-email') }, person.cookie));
      ok(await post('/auth/forgot-password', { email: person.email }));
      const token = await tokenTo(person.email, '/reset-password');
      const password = (n) => `another-passphrase-${n}`;
      const answers = await times(5, (n) => post('/auth/reset-password', { token, password: password(n) }));
      assert.deepEqual(statuses(answers), [200, 400, 400, 400, 400], round);
      const winner = answers.findIndex((answer) => answer.status === 200);
      const entered = await times(5, (n) => post('/auth/login', { email: person.email, password: password(n) }));
      assert.deepEqual(entered.map((answer) => Boolean(answer.cookie)), [0, 1, 2, 3, 4].map((n) => n === winner), round);
    });
  });

  test('an invitation is accepted once', async () => {
    const { data } = ok(await ask(owner, 'GET', '/auth/organization/users'));
    const roleId = data.roles.find((role) => role.preset === 'content-editor').id;
    await rounds(async (round) => {
      const email = `${nameOf('hired', round)}-${run}@builder.test`;
      ok(await post('/auth/organization/invitations', { email, roleId, storeIds: [US] }, owner));
      const token = await tokenTo(email, '/invitation');
      const answers = await times(5, (n) =>
        post('/auth/invitations/accept', { token, password: `another-passphrase-${n}`, firstName: 'New', lastName: 'Hand' }));
      assert.equal(answers.filter((answer) => answer.status === 200).length, 1, `${round}: ${JSON.stringify(answers)}`);
      assert.ok(answers.every((answer) => answer.status < 500), JSON.stringify(answers));
    });
  });

  // --------------------------------------------------------------------- apps

  test('an address kept by its owner starts two-step afresh', async () => {
    const person = await signUp('kept');
    ok(await post('/stores', { name: 'Kept', handle: `kept-${run}`, type: 'live' }, person.cookie));
    await enrol(person);
    ok(await post('/auth/forgot-password', { email: person.email }));
    const token = await tokenTo(person.email, '/reset-password');
    ok(await post('/auth/reset-password', { token, password: 'the-owner-chose-this-one', choice: 'keep' }));
    const [row] = await rows('SELECT mfa_enabled AS up, mfa_last_step AS step FROM users WHERE id = ?', [person.id]);
    assert.deepEqual([Number(row.up), row.step, await codesLeft(person)], [0, null, 0]);
  });

  test('an app exchanges its code for one token', async () => {
    const { data: partners } = ok(await ask(owner, 'GET', '/partners'));
    const partnerId = partners[0]?.id
      ?? ok(await post('/partners', { name: 'Once Partner', payoutCurrency: 'USD' }, owner)).data.id;
    const redirectUri = 'https://once.example/callback';
    const { data: app } = ok(await post(`/partners/${partnerId}/apps`, {
      name: 'Once', handle: `once-${run}`, appUrl: 'https://once.example', redirectUris: [redirectUri],
      requestedScopes: ['read_products'], distribution: 'public',
    }, owner));
    ok(await ask(owner, 'PATCH', `/partners/${partnerId}/apps/${app.id}`, { status: 'published', version: app.version }));

    await rounds(async (round) => {
      const { data } = ok(await post('/oauth/authorize', {
        clientId: app.clientId, redirectUri, scopes: ['read_products'], tokenType: 'offline',
      }, owner));
      const before = Number((await rows('SELECT COUNT(*) AS n FROM app_tokens WHERE app_id = ?', [app.id]))[0].n);
      const answers = await times(4, () => post('/oauth/token', {
        client_id: app.clientId, client_secret: app.clientSecret, code: data.code, redirect_uri: redirectUri,
      }));
      assert.equal(answers.filter((answer) => answer.rest.access_token).length, 1, `${round}: ${JSON.stringify(answers)}`);
      const made = Number((await rows('SELECT COUNT(*) AS n FROM app_tokens WHERE app_id = ?', [app.id]))[0].n);
      assert.equal(made, before + 1, round);
      // Ten exchanges a client may make at once, and one more each second.
      await new Promise((resolve) => setTimeout(resolve, 4000));
    });
  });

  // ------------------------------------------------- the two smaller findings

  test('a webhook is removed once, and another store’s is answered like none', async () => {
    const make = async (store) => {
      const id = randomUUID();
      await pool.query(
        `INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, status, consecutive_failures, version)
         VALUES (?,?,?,'catalog.product.published','https://example.com/in',?,'active',0,1)`,
        [id, store, id, 's'.repeat(64)],
      );
      return id;
    };
    const remove = (id) => ask(owner, 'DELETE', `/platform/webhooks/${id}`);
    const [ours, theirs] = [await make(US), await make(THEIRS)];

    const removed = await remove(ours);
    assert.deepEqual([removed.status, removed.data], [200, { id: ours, removed: true }]);
    const [again, foreign, never] = [await remove(ours), await remove(theirs), await remove(randomUUID())];
    assert.deepEqual([never.status, never.reason], [404, 'webhooks.error.gone']);
    const said = ({ status, data, reason }) => ({ status, data, reason });
    assert.deepEqual([said(again), said(foreign)], [said(never), said(never)]);
    const [row] = await rows('SELECT deleted_at FROM webhook_subscriptions WHERE id = ?', [theirs]);
    assert.equal(row.deleted_at, null);
  });

  test('the way back after signing in is on this site', async () => {
    const back = async (returnPath) =>
      ok(await post('/auth/login', { email: 'dev@acme.test', password: PASSWORD, returnPath })).data.returnPath;
    assert.equal(await back('/store/acme-us/products?q=a%26b'), '/store/acme-us/products?q=a%26b');
    for (const hostile of ['/%09/evil.example', '/\t/evil.example', '/..//evil.example', '//evil.example']) {
      assert.equal(await back(hostile), null, JSON.stringify(hostile));
    }
  });
});
