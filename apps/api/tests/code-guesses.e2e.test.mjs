/**
 * apps/api · tests/code-guesses.e2e.test.mjs
 * How many two-step codes are looked at when many are sent at once, and when
 * they are spread over sign-ins and addresses.
 *
 * Over HTTP, and in each database for the statements that count.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import { authManifest } from '../dist/auth/auth.manifest.js';
import { generateRecoveryCodes, generateTotp, generateTotpSecret } from '../dist/auth/domain/index.js';
import { SqlLoginFlowRepository } from '../dist/auth/infrastructure/session.repository.js';
import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { buildEntityDdl } from '../dist/core/database/schema-builder.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { PASSWORD } from './people.mjs';
import { psqlPool } from './psql-sessions.mjs';
import { skipNote, worktreeDatabase } from './stack.mjs';

const LIMIT = 5;
const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('code guesses', OWN_API_NEEDS));

const all = (count, make) => Promise.all(Array.from({ length: count }, (_, index) => make(index)));
const run = Date.now().toString(36);
/** Six digits that open nothing within three minutes. */
const wrongCode = (secret, n) => {
  const right = new Set([-90, -60, -30, 0, 30, 60, 90].map((s) => generateTotp(secret, Date.now() + s * 1000)));
  for (let code = n * 7919 + 13; ; code += 1) {
    const text = String(code % 1e6).padStart(6, '0');
    if (!right.has(text)) return text;
  }
};
const places = (count) => Object.entries({ first: 0, middle: count / 2, last: count - 1, absent: -1 });

describe('guessing two-step codes', { skip: SKIP, concurrency: 1, timeout: 600_000 }, () => {
  let api;
  let pool;
  let owner;
  let visitor = 0;

  /** Every request from an address of its own, as somebody guessing would. */
  const ask = async (cookie, method, path, body) => {
    visitor += 1;
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method,
      headers: {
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
  const post = (path, body, cookie = null) => ask(cookie, 'POST', path, body);
  const rows = async (sql, values = []) => (await pool.query(sql, values))[0];
  const ok = (answer) => {
    assert.ok(answer.status < 300, JSON.stringify(answer));
    return answer;
  };

  /** Somebody with two-step on, whose present code is not used yet. */
  const person = async (name, locale) => {
    const email = `${name}-${run}@guess.test`;
    const { data } = ok(await post('/auth/login', { email }));
    const { cookie } = ok(await post('/auth/login', { rid: data.rid, newPassword: PASSWORD }));
    const { data: me } = ok(await ask(cookie, 'GET', '/auth/me'));
    if (locale) await rows('UPDATE users SET locale = ? WHERE id = ?', [locale, me.id]);
    const { data: begun } = ok(await post('/auth/mfa/begin', {}, cookie));
    const on = ok(await post('/auth/mfa/confirm', { code: generateTotp(begun.secret, Date.now() - 30_000) }, cookie));
    return { email, cookie, id: me.id, secret: begun.secret, recovery: on.data.recoveryCodes };
  };
  const halfWay = async (someone, password = PASSWORD) => {
    const { data } = ok(await post('/auth/login', { email: someone.email, password }));
    assert.equal(data.step, 'mfa');
    return data.rid;
  };
  const counted = async (someone) =>
    (await rows('SELECT mfa_wrong_codes AS wrong, mfa_wrong_at AS lastAt FROM users WHERE id = ?', [someone.id]))[0];
  const set = (someone, wrong, minutesAgo) =>
    rows('UPDATE users SET mfa_wrong_codes = ?, mfa_wrong_at = ? WHERE id = ?', [wrong, new Date(Date.now() - minutesAgo * 60_000), someone.id]);
  const weighed = (answers) =>
    answers.filter(({ cookie, reason }) => cookie || ['state.code.rejected', 'auth.error.codeUsed', 'auth.error.credentials'].includes(reason)).length;
  const mailTo = async (someone, what) => {
    const { data } = ok(await ask(owner, 'GET', '/dev/mail?limit=100'));
    return data.messages.map((entry) => JSON.stringify(entry)).filter((text) => text.includes(someone.email) && text.includes(what));
  };
  const soon = async (find, wanted) => {
    let found = [];
    for (const until = Date.now() + 10_000; Date.now() < until; await new Promise((resolve) => setTimeout(resolve, 100))) {
      found = await find();
      if (found.length >= wanted) break;
    }
    return found;
  };

  before(async () => {
    api = await startOwnApi('_guesses', { MAIL_TRANSPORT: 'memory', TRUSTED_PROXIES: '127.0.0.1' });
    pool = await createMysqlPool(api.database);
    owner = ok(await post('/auth/login', { email: 'dev@acme.test', password: PASSWORD })).cookie;
    ok(await post('/auth/switch-store', { storeId: 'seed-store-us' }, owner));
  });
  after(async () => {
    await pool?.end();
    await api?.stop();
  });

  for (const [place, right] of places(100)) {
    test(`100 codes at once, the right one ${place}: no more than ${LIMIT} are looked at`, async () => {
      const someone = await person(`burst-${place}`);
      const rid = await halfWay(someone);
      const answers = await all(100, (n) =>
        post('/auth/login', { rid, code: n === right ? generateTotp(someone.secret) : wrongCode(someone.secret, n) }));
      assert.ok(weighed(answers) <= LIMIT, `${weighed(answers)} were looked at`);
      assert.ok(weighed(answers) > 0);
      assert.ok(answers.filter(({ cookie }) => cookie).length <= (place === 'absent' ? 0 : 1));
      if (place === 'absent') assert.equal(weighed(answers), LIMIT);
    });
  }

  test('100 recovery codes at once: no more than 5 are looked at', async () => {
    const someone = await person('recovery-burst');
    const rid = await halfWay(someone);
    const answers = await all(100, (n) => post('/auth/login', { rid, useRecoveryCode: true, code: `AAAAA-${1000 + n}` }));
    assert.equal(weighed(answers), LIMIT);
  });

  test('100 passwords at once in one sign-in: no more than 5 are looked at', async () => {
    const someone = await person('password-burst');
    const { data } = ok(await post('/auth/login', { email: someone.email }));
    const answers = await all(100, (n) => post('/auth/login', { rid: data.rid, email: someone.email, password: `not the password ${n}` }));
    assert.equal(weighed(answers), LIMIT);
  });

  test('a right password after four wrong ones still goes on, and has one code left', async () => {
    const someone = await person('last-attempt');
    const { data } = ok(await post('/auth/login', { email: someone.email }));
    const give = (password) => post('/auth/login', { rid: data.rid, email: someone.email, password });
    for (let n = 0; n < 4; n += 1) assert.equal((await give('not it')).reason, 'auth.error.credentials');
    assert.equal(ok(await give(PASSWORD)).data.step, 'mfa');
    const code = (n) => post('/auth/login', { rid: data.rid, code: wrongCode(someone.secret, n) });
    assert.equal((await code(1)).reason, 'state.code.rejected');
    assert.equal((await code(2)).reason, 'auth.error.startAgain');
  });

  test('wrong codes add up over sign-ins and addresses, also at the same moment', async () => {
    const someone = await person('spread');
    const rids = await all(20, () => halfWay(someone));
    const answers = await all(100, (n) => post('/auth/login', { rid: rids[n % 20], code: wrongCode(someone.secret, n) }));
    assert.equal(weighed(answers), LIMIT);
    assert.equal(answers.filter(({ reason }) => reason === 'auth.error.codesPaused').length, 95);
    assert.equal((await counted(someone)).wrong, LIMIT);
  });

  test('during the pause a right and a wrong code get the same answer, with the ways in', async () => {
    const someone = await person('same-answer');
    await set(someone, 11, 0);
    const wrong = await post('/auth/login', { rid: await halfWay(someone), code: wrongCode(someone.secret, 1) });
    const right = await post('/auth/login', { rid: await halfWay(someone), code: generateTotp(someone.secret) });
    assert.equal(right.reason, 'auth.error.codesPaused');
    assert.deepEqual(right, wrong);
    assert.deepEqual(right.errors[0].params, { minutes: 60 });
    assert.match(right.errors[0].detail, /recovery code.*password reset/);
    assert.equal((await counted(someone)).wrong, 11, 'a code nobody looked at does not count');
    // The code that was not looked at is not used either.
    await set(someone, 11, 61);
    ok(await post('/auth/login', { rid: await halfWay(someone), code: generateTotp(someone.secret) }));
    assert.equal((await counted(someone)).wrong, 8, 'the owner takes three off, not all');
  });

  test('a recovery code leads in during the pause, and leaves it as it is', async () => {
    const someone = await person('recovery-way');
    await set(someone, 13, 0);
    const rid = await halfWay(someone);
    assert.equal((await post('/auth/login', { rid, code: generateTotp(someone.secret) })).reason, 'auth.error.codesPaused');
    assert.ok(ok(await post('/auth/login', { rid, useRecoveryCode: true, code: someone.recovery[0] })).cookie);
    assert.equal((await post('/auth/login', { rid: await halfWay(someone), code: generateTotp(someone.secret) })).reason, 'auth.error.codesPaused');
  });

  test('a password reset leads in during the pause, one code at a time', async () => {
    const someone = await person('reset-way');
    // An address nobody has confirmed starts afresh with a reset, without two-step.
    await rows('UPDATE users SET email_verified_at = ? WHERE id = ?', [new Date(), someone.id]);
    await set(someone, 13, 0);
    const reset = async (newPassword) => {
      const before = (await mailTo(someone, '/reset-password?token=')).length;
      ok(await post('/auth/forgot-password', { email: someone.email }));
      const letters = await soon(() => mailTo(someone, '/reset-password?token='), before + 1);
      const tokens = letters.map((text) => /token=([A-Za-z0-9_-]+)/.exec(text)[1]);
      for (const token of tokens) {
        if ((await post('/auth/reset-password', { token, password: newPassword })).status < 300) return;
      }
      assert.fail('no letter worked');
    };
    await reset('another-fine-passphrase');
    const rid = await halfWay(someone, 'another-fine-passphrase');
    assert.equal((await post('/auth/login', { rid, code: wrongCode(someone.secret, 1) })).reason, 'state.code.rejected');
    assert.equal((await post('/auth/login', { rid, code: generateTotp(someone.secret) })).reason, 'auth.error.codesPaused');
    assert.equal((await counted(someone)).wrong, 14);
    await reset('a-third-fine-passphrase');
    assert.ok(ok(await post('/auth/login', { rid: await halfWay(someone, 'a-third-fine-passphrase'), code: generateTotp(someone.secret) })).cookie);
  });

  test('the owner gets one email when the first pause begins, in their language', async () => {
    const someone = await person('told', 'fr-FR');
    await set(someone, 3, 0);
    const rid = await halfWay(someone);
    await post('/auth/login', { rid, code: wrongCode(someone.secret, 1) });
    assert.deepEqual(await mailTo(someone, 'code-guesses'), []);
    await post('/auth/login', { rid, code: wrongCode(someone.secret, 2) });
    await post('/auth/login', { rid, code: wrongCode(someone.secret, 3) });
    const letters = await soon(() => mailTo(someone, 'code-guesses'), 1);
    assert.equal(letters.length, 1);
    assert.match(letters[0], /Codes de validation erronés/);
    assert.match(letters[0], /\/forgot-password/);
  });

  test('turning two-step off and on again starts without a pause', async () => {
    const someone = await person('off-and-on');
    await set(someone, 13, 0);
    // The app's code is not looked at now. A recovery code is.
    const off = (given) => post('/auth/mfa/disable', { password: PASSWORD, ...given }, someone.cookie);
    assert.equal((await off({ code: generateTotp(someone.secret) })).reason, 'auth.error.codesPaused');
    ok(await off({ code: someone.recovery[0], useRecoveryCode: true }));
    assert.deepEqual({ ...(await counted(someone)) }, { wrong: 0, lastAt: null });
  });

  test('the password for turning two-step off and for new codes: five tries, shared', async () => {
    const someone = await person('password-again');
    const both = ['/auth/mfa/disable', '/auth/mfa/recovery-codes'];
    const answers = await all(40, (n) => post(both[n % 2], { password: `guess ${n}` }, someone.cookie));
    assert.equal(answers.filter(({ reason }) => reason === 'security.error.password').length, LIMIT);
    assert.equal(answers.filter(({ status }) => status === 429).length, 35);
    for (const path of both) assert.equal((await post(path, { password: PASSWORD }, someone.cookie)).status, 429);
    // Right ones cost nothing.
    const other = await person('password-again-right');
    for (let n = 0; n < 8; n += 1) {
      const { data } = ok(await post('/auth/mfa/recovery-codes', { password: PASSWORD, code: other.recovery[0], useRecoveryCode: true }, other.cookie));
      other.recovery = data.recoveryCodes;
    }
  });

  test('wrong codes on the account page count with those of signing in', async () => {
    const someone = await person('same-count');
    await set(someone, 3, 0);
    for (const reason of ['state.code.rejected', 'state.code.rejected', 'auth.error.codesPaused']) {
      const answer = await post('/auth/mfa/disable', { password: PASSWORD, code: wrongCode(someone.secret, 1) }, someone.cookie);
      assert.deepEqual([answer.status, answer.reason], [400, reason]);
    }
    assert.equal((await counted(someone)).wrong, 5);
    const letters = await soon(() => mailTo(someone, 'code-guesses'), 1);
    assert.equal(letters.length, 1, 'and the owner hears of it');
  });
});

const engines = {
  async mysql() {
    if (SKIP) return null;
    const pool = await createMysqlPool(await worktreeDatabase('_guesses_sql'));
    return { dialect: mysqlDialect, executor: new MysqlExecutor({ pool }), end: () => pool.end() };
  },
  async postgres() {
    const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
    if (!database) return console.log(skipNote('Postgres database', 'DF_TEST_PG_DATABASE'));
    const schema = 'code_guesses';
    const pool = psqlPool(database, schema);
    await pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema};`);
    for (const entity of authManifest.entities.filter(({ tableName }) => ['users', 'login_flows'].includes(tableName))) {
      const resource = authManifest.resources?.find((candidate) => candidate.entity === entity.name) ?? { fields: [] };
      await pool.raw(`${buildEntityDdl(postgresDialect, entity, resource).createTable};`);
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
  test(`${name}: many at once, one is let in and five are looked at`, { timeout: 120_000 }, async (t) => {
    const db = await open();
    if (!db) return t.skip();
    try {
      const query = new Query(db.executor, db.dialect, { storeScopedTables: [] });
      const flows = new SqlLoginFlowRepository(query);
      const at = new Date();
      const ends = new Date(at.getTime() + 600_000);
      const setUp = async (step = 'mfa', sharing = null) => {
        const secret = sharing?.secret ?? generateTotpSecret();
        const userId = sharing?.userId ?? randomUUID();
        const codes = generateRecoveryCodes();
        if (!sharing) {
          await query.table('users', { scope: 'none' }).insert([{
            id: userId, handle: userId, email: `${userId}@guess.test`, status: 'active', mfa_enabled: true,
            mfa_secret: secret, recovery_code_hashes: JSON.stringify(codes.hashes), version: 1,
          }]);
        }
        const rid = randomUUID();
        await flows.create({ rid, step, intent: 'store', email: null, userId, returnPath: null, attempts: 0, startedAt: at, expiresAt: ends });
        const from = await flows.find(rid);
        const weigh = (code, kind = 'authenticator') =>
          flows.weighSecondFactor(from, { ...from, step: 'store-select' }, { kind, code }, at);
        return { secret, userId, from, weigh, recovery: codes.plaintext };
      };
      const tally = (outcomes) => outcomes.reduce((sum, { outcome }) => ({ ...sum, [outcome]: (sum[outcome] ?? 0) + 1 }), {});

      const guessed = await setUp();
      assert.deepEqual(tally(await all(30, (n) => guessed.weigh(wrongCode(guessed.secret, n)))), { wrong: 5, moved: 25 });

      const right = await setUp();
      assert.deepEqual(tally(await all(12, () => right.weigh(generateTotp(right.secret, at.getTime())))), { passed: 1, moved: 11 });

      const first = await setUp();
      const others = await Promise.all([1, 2, 3].map(() => setUp('mfa', first)));
      const code = generateTotp(first.secret, at.getTime());
      assert.deepEqual(tally(await Promise.all([first, ...others].map(({ weigh }) => weigh(code)))), { passed: 1, used: 3 });

      const spread = await setUp();
      const beside = await Promise.all(Array.from({ length: 7 }, () => setUp('mfa', spread)));
      const outcomes = await all(24, (n) => [spread, ...beside][n % 8].weigh(wrongCode(spread.secret, n)));
      assert.deepEqual(tally(outcomes), { wrong: 5, paused: 19 });
      assert.equal((await spread.weigh(spread.recovery[0], 'recovery')).outcome, 'passed', 'a recovery code is not paused');

      const password = await setUp('password');
      assert.equal((await all(20, () => flows.takeAttempt(password.from))).filter(Boolean).length, 5);
      assert.equal(await flows.advance(password.from, { ...password.from, step: 'mfa' }), true, 'the fifth may be the right one');
      assert.equal((await flows.find(password.from.rid)).attempts, 4, 'and gives its attempt back');
    } finally {
      await db.end();
    }
  });
}
