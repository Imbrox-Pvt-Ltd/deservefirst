/**
 * apps/api · tests/late-access.e2e.test.mjs
 * A write that gives access, held between its check and its row, while the
 * owner of the account answers "keep".
 *
 * Every way to give lasting access, in both orders. The test itself holds the
 * row that both sides take first, sees each of them arrive and wait for it, and
 * lets go: so nothing here depends on how long anything takes. Whichever was
 * first, afterwards nobody else has access that the owner is not shown.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { generateTotp } from '../dist/auth/domain/mfa.js';
import { LastingAccess } from '../dist/core/lasting-access/index.js';
import { MysqlExecutor, createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { platformContext, storefrontContext, withCredential, withRequestContext } from '../dist/core/tenant-context/index.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { PASSWORD, people } from './people.mjs';
import { skipNote } from './stack.mjs';

const OURS = 'the-real-owner-chose-this';
const BACK = 'https://app.test/back';

let api;
let pool;
let crowd;
let receiver;
const hits = [];

const rows = async (sql, values = []) => (await pool.query(sql, values))[0];
const count = async (sql, values) => Number(Object.values((await rows(sql, values))[0])[0]);
const ok = (answer, status = 201) => {
  assert.equal(answer.status, status, JSON.stringify(answer));
  return answer.data;
};
const until = async (what, found) => {
  for (const end = Date.now() + 15_000; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) {
    if (await found()) return;
  }
  assert.fail(`never happened: ${what}`);
};

/**
 * Waits until this many requests stand at the row the test holds, or at one the
 * first of them holds meanwhile. They get it in the order they came to it.
 *
 * Read from the list of statements under way. Only a write to such a row
 * counts: while it is held none can finish, so one that is there waits. Any
 * other statement may just be slow, and a request still on its way to the row
 * would be taken for the first there. The databases' own lists of waiting
 * transactions will not do: MariaDB shows an old one for as long as anybody on
 * the server keeps asking.
 */
const waitFor = async (what, number, ...held) => {
  const name = new URL(api.database).pathname.slice(1);
  let earlier = [];
  await until(what, async () => {
    const now = (await rows(
      `SELECT ID AS id, INFO AS statement FROM information_schema.PROCESSLIST
       WHERE DB = ? AND COMMAND IN ('Query', 'Execute') AND ID <> CONNECTION_ID()`,
      [name],
    ))
      .filter(({ statement }) => held.some(([table, id]) =>
        statement?.startsWith(`UPDATE \`${table}\``) && statement.includes(`'${id}'`)))
      .map((row) => `${row.id} ${row.statement}`);
    const still = now.filter((one) => earlier.includes(one));
    earlier = now;
    return still.length === number;
  });
};

const resetLink = async (email) => {
  ok(await crowd.ask(null, 'POST', '/auth/forgot-password', { email }), 200);
  let token;
  await until(`a letter to ${email}`, async () => {
    const { data } = await crowd.reader('GET', '/dev/mail?limit=100');
    token = data.messages.map((entry) => JSON.stringify(entry))
      .filter((text) => text.includes(email) && text.includes('/reset-password?token='))
      .map((text) => /token=([A-Za-z0-9_-]+)/.exec(text)[1])[0];
    return Boolean(token);
  });
  return token;
};

/** Somebody who signs up with an address that is not theirs. */
const stranger = async (name) => {
  const session = await crowd.signUp(name);
  const { data: me } = await session('GET', '/auth/me');
  return { name, email: crowd.address(name), session, userId: me.id };
};
/** The same, with a shop. */
const shopkeeper = async (name) => {
  const who = await stranger(name);
  const handle = who.email.split('@')[0];
  const { id: storeId } = ok(await who.session('POST', '/stores', { name: `${name} shop`, handle, type: 'live' }));
  ok(await who.session('POST', '/auth/switch-store', { storeId }), 200);
  const [{ company }] = await rows('SELECT organization_id AS company FROM stores WHERE id = ?', [storeId]);
  return { ...who, handle, storeId, company };
};
const colleague = async (of, name) =>
  crowd.hire(of.session, name, await crowd.readyMade(of.session, 'store-administrator'), [of.storeId]);

const partnerOf = async (who) =>
  ok(await who.session('POST', '/partners', { name: `${who.name} agency`, payoutCurrency: 'USD' })).id;
const appOf = async (who, partnerId, webhookUrl) =>
  ok(await who.session('POST', `/partners/${partnerId}/apps`, {
    name: 'An app', handle: `app-${randomUUID().slice(0, 8)}`, distribution: 'custom',
    redirectUris: [BACK], requestedScopes: [], ...(webhookUrl ? { webhookUrl } : {}),
  }));
/** A shop of their own and one their agency builds, each with an address that waits to be let back in. */
const inTwoCompanies = async (name) => {
  const of = await shopkeeper(name);
  const partnerId = await partnerOf(of);
  const built = ok(await of.session('POST', '/stores', {
    name: 'Built', handle: `${of.handle}-built`, type: 'development', partnerId,
  }));
  const stores = await rows('SELECT id, organization_id AS company FROM stores WHERE id IN (?, ?)', [of.storeId, built.id]);
  stores.sort((one, other) => (one.company < other.company ? -1 : 1));
  assert.notEqual(stores[0].company, stores[1].company);
  const hooks = stores.map(() => randomUUID());
  for (const [index, store] of stores.entries()) {
    await pool.query(
      `INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, status, disabled_reason, version)
       VALUES (?, ?, UUID(), 'apps.app.installed', 'https://late.test/hook', 'x', 'paused', 'access-review', 1)`,
      [hooks[index], store.id],
    );
  }
  // Both sides take the companies in this order, so the first is where they meet.
  return { ...of, company: stores[0].company, stores, hooks };
};
const consent = (as, app) =>
  as('POST', '/oauth/authorize', { clientId: app.clientId, redirectUri: BACK, scopes: [], tokenType: 'online' });
const twoStep = async (who) => {
  const { data } = await who.session('POST', '/auth/mfa/begin');
  return { code: generateTotp(data.secret) };
};
/** On, and what it asks for to be changed. */
const withTwoStep = async (who) => {
  const { recoveryCodes: [code] } = ok(await who.session('POST', '/auth/mfa/confirm', await twoStep(who)), 200);
  return { password: PASSWORD, code, useRecoveryCode: true };
};
const eventOf = async (as) => (await as('GET', '/platform/webhook-events')).data[0].type;
const keepIt = (token) => crowd.ask(null, 'POST', '/auth/reset-password', { token, password: OURS, choice: 'keep' });

/**
 * Who gives what. Each sets it up and returns the account, the request to be
 * held, and what counts the rows that request writes.
 */
const WRITERS = {
  'an address events are sent to': async (name) => {
    const of = await shopkeeper(name);
    const mate = await colleague(of, `${name}-mate`);
    const eventType = await eventOf(of.session);
    return {
      of,
      send: () => mate('POST', '/platform/webhooks', { eventType, url: 'https://late.test/hook' }),
      wrote: () => count('SELECT COUNT(*) FROM webhook_subscriptions WHERE store_id = ?', [of.storeId]),
    };
  },
  'an invitation': async (name) => {
    const of = await shopkeeper(name);
    const roleId = await crowd.readyMade(of.session, 'store-administrator');
    return {
      of,
      send: () => of.session('POST', '/auth/organization/invitations', {
        email: crowd.address(`${name}-guest`), roleId, storeIds: [of.storeId],
      }),
      wrote: () => count('SELECT COUNT(*) FROM memberships WHERE store_id = ? AND user_id <> ?', [of.storeId, of.userId]),
    };
  },
  'more access for a colleague': async (name) => {
    const of = await shopkeeper(name);
    const mate = await crowd.hire(of.session, `${name}-mate`, await crowd.readyMade(of.session, 'content-editor'), [of.storeId]);
    const { data: me } = await mate('GET', '/auth/me');
    const roleId = await crowd.readyMade(of.session, 'store-administrator');
    return {
      of,
      send: () => of.session('POST', `/auth/organization/members/${me.id}/access`, { roleId, storeIds: [of.storeId] }),
      done: 200,
      wrote: () => count(
        "SELECT COUNT(*) FROM role_assignments a JOIN roles r ON r.id = a.role_id WHERE a.user_id = ? AND r.handle LIKE '%store-administrator%'",
        [me.id],
      ),
    };
  },
  'an app, the address it is told things at, and its code': async (name) => {
    const of = await shopkeeper(name);
    const mate = await colleague(of, `${name}-mate`);
    const author = await stranger(`${name}-author`);
    const app = await appOf(author, await partnerOf(author), 'https://app.test/hook');
    return {
      of,
      send: () => consent(mate, app),
      done: 200,
      wrote: () => count(
        `SELECT (SELECT COUNT(*) FROM app_installations WHERE store_id = ?) + (SELECT COUNT(*) FROM app_authorization_codes WHERE store_id = ?)
           + (SELECT COUNT(*) FROM webhook_subscriptions WHERE store_id = ?)`,
        [of.storeId, of.storeId, of.storeId],
      ),
    };
  },
  'the token for an app’s code': async (name) => {
    const of = await shopkeeper(name);
    const author = await stranger(`${name}-author`);
    const app = await appOf(author, await partnerOf(author));
    const { code } = ok(await consent(of.session, app), 200);
    return {
      of,
      send: async () => {
        const response = await fetch(`${api.url}/2026-01/oauth/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ client_id: app.clientId, client_secret: app.clientSecret, code, redirect_uri: BACK }),
        });
        return { status: response.status, body: await response.text() };
      },
      done: 200,
      refused: 400,
      wrote: () => count('SELECT COUNT(*) FROM app_tokens WHERE store_id = ?', [of.storeId]),
    };
  },
  // A partner's access is not offered at present, so there is no request to hold;
  // the row one would write is held in the same way where it can be reached.
  'everything let back in, in two companies at once': async (name) => {
    const of = await inTwoCompanies(name);
    return {
      of,
      send: () => of.session('POST', '/auth/access-review', { ids: of.hooks, allow: true }),
      done: 200,
      // Opened, and then paused again by "keep": each counts one up.
      wrote: () => count('SELECT SUM(version) FROM webhook_subscriptions WHERE id IN (?, ?)', of.hooks),
    };
  },
  'another store in the company': async (name) => {
    const of = await shopkeeper(name);
    return {
      of,
      send: () => of.session('POST', '/stores', { name: 'Second', handle: `${of.handle}-2`, type: 'live' }),
      wrote: () => count('SELECT COUNT(*) FROM stores WHERE handle = ?', [`${of.handle}-2`]),
    };
  },
  'a store a partner builds': async (name) => {
    const of = await stranger(name);
    const partnerId = await partnerOf(of);
    const handle = of.email.split('@')[0];
    const build = (as) => of.session('POST', '/stores', { name: as, handle: as, type: 'development', partnerId });
    const first = ok(await build(`${handle}-one`));
    const [{ company }] = await rows('SELECT organization_id AS company FROM stores WHERE id = ?', [first.id]);
    return {
      of: { ...of, company },
      send: () => build(`${handle}-two`),
      wrote: () => count('SELECT COUNT(*) FROM stores WHERE handle = ?', [`${handle}-two`]),
    };
  },
  'a first store': async (name) => {
    const of = await stranger(name);
    await partnerOf(of);
    const handle = of.email.split('@')[0];
    return {
      of,
      send: () => of.session('POST', '/stores', { name: 'First', handle, type: 'live' }),
      wrote: () => count(
        'SELECT (SELECT COUNT(*) FROM stores WHERE handle = ?) + (SELECT COUNT(*) FROM memberships WHERE user_id = ?)',
        [handle, of.userId],
      ),
    };
  },
  'a token for a build server': async (name) => {
    const of = await stranger(name);
    const partnerId = await partnerOf(of);
    const app = await appOf(of, partnerId);
    return {
      of,
      send: () => of.session('POST', `/partners/${partnerId}/apps/${app.id}/automation-tokens`, { name: 'CI' }),
      wrote: () => count('SELECT COUNT(*) FROM app_automation_tokens WHERE partner_id = ?', [partnerId]),
    };
  },
  'two-step sign-in turned on': async (name) => {
    const of = { ...(await shopkeeper(name)), company: undefined };
    const answer = await twoStep(of);
    return { of, send: () => of.session('POST', '/auth/mfa/confirm', answer), done: 200, wrote: null };
  },
  'two-step sign-in turned off': async (name) => {
    const of = { ...(await shopkeeper(name)), company: undefined };
    const both = await withTwoStep(of);
    return { of, send: () => of.session('POST', '/auth/mfa/disable', both), done: 200, wrote: null };
  },
  'new recovery codes': async (name) => {
    const of = { ...(await shopkeeper(name)), company: undefined };
    const both = await withTwoStep(of);
    return { of, send: () => of.session('POST', '/auth/mfa/recovery-codes', both), done: 200, wrote: null };
  },
};

/** Access that somebody other than the owner has now, or that works without them. */
const stillOpen = async ({ userId }) => {
  const stores = 'SELECT store_id FROM memberships WHERE user_id = ? AND deleted_at IS NULL';
  const found = {
    addresses: `SELECT COUNT(*) FROM webhook_subscriptions WHERE status = 'active' AND store_id IN (${stores})`,
    apps: `SELECT COUNT(*) FROM app_installations WHERE status = 'installed' AND store_id IN (${stores})`,
    codes: `SELECT COUNT(*) FROM app_authorization_codes WHERE used_at IS NULL AND store_id IN (${stores})`,
    tokens: `SELECT COUNT(*) FROM app_tokens WHERE user_id IS NOT NULL AND revoked_at IS NULL AND store_id IN (${stores})`,
    seats: `SELECT COUNT(*) FROM memberships WHERE status IN ('active','pending') AND user_id <> '${userId}' AND store_id IN (${stores})`,
    sessions: `SELECT COUNT(*) FROM sessions WHERE revoked_at IS NULL AND user_id <> '${userId}' AND store_id IN (${stores})`,
    ownSessions: 'SELECT COUNT(*) FROM sessions WHERE revoked_at IS NULL AND user_id = ?',
    buildTokens: "SELECT COUNT(*) FROM app_automation_tokens WHERE revoked_at IS NULL AND partner_id IN (SELECT partner_id FROM partner_staff WHERE user_id = ? AND role = 'owner')",
    // The stores the owner's own partner built stay with it.
    partners: `SELECT COUNT(*) FROM partner_store_links l WHERE l.status = 'active' AND l.store_id IN (${stores})
      AND NOT (l.created_by_partner = 1 AND l.partner_id IN (SELECT partner_id FROM partner_staff WHERE user_id = '${userId}'))`,
    twoStep: "SELECT COUNT(*) FROM users WHERE id = ? AND (mfa_enabled = 1 OR mfa_secret IS NOT NULL OR recovery_code_hashes NOT IN ('[]'))",
  };
  const open = {};
  for (const [name, sql] of Object.entries(found)) {
    const left = await count(sql, [userId]);
    if (left > 0) open[name] = left;
  }
  return open;
};

describe('a write that gives access, while "keep" is answered', { concurrency: false }, () => {
  before(async () => {
    if (!OWN_API_WANTED) return console.log(skipNote('late access', OWN_API_NEEDS));
    receiver = createServer((request, response) => hits.push(() => response.end())).listen(0, '127.0.0.1');
    await once(receiver, 'listening');
    api = await startOwnApi('_late', { MAIL_TRANSPORT: 'memory', DF_WEBHOOK_ALLOW_LOOPBACK: 'true' });
    pool = await createMysqlPool(api.database);
    crowd = people(api.url);
    crowd.reader = await crowd.signIn('dev@acme.test');
    ok(await crowd.reader('POST', '/auth/switch-store', { storeId: 'seed-store-us' }), 200);
  });
  after(async () => {
    receiver?.close();
    receiver?.closeAllConnections();
    await api?.stop();
    await pool?.end();
  });

  let at = 0;
  for (const [what, ready] of Object.entries(WRITERS)) {
    for (const first of ['write', 'keep']) {
      test(`${what}: ${first === 'write' ? 'written first, it is paused' : 'written second, it is refused'}`, async (t) => {
        if (!api) return t.skip();
        at += 1;
        const { of, send, wrote, done = 201, refused = 401 } = await ready(`late${at}`);
        const token = await resetLink(of.email);
        const before = wrote && (await wrote());
        const keep = () => keepIt(token);

        const holder = await pool.getConnection();
        let answers;
        try {
          await holder.query('START TRANSACTION');
          const row = of.company ? ['organizations', of.company] : ['users', of.userId];
          await holder.query(`SELECT id FROM ${row[0]} WHERE id = ? FOR UPDATE`, [row[1]]);
          const [one, two] = first === 'write' ? [send, keep] : [keep, send];
          const begun = [one()];
          await waitFor('the first one waits', 1, row);
          begun.push(two());
          await waitFor('the second one waits', 2, row);
          await holder.query('ROLLBACK');
          answers = await Promise.all(begun);
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
        }
        const [written, kept] = first === 'write' ? answers : answers.reverse();
        assert.equal(kept.status, 200, JSON.stringify(kept));
        assert.equal(written.status, first === 'write' ? done : refused, JSON.stringify(written));
        if (wrote) {
          const more = (await wrote()) - before;
          assert.equal(more > 0, first === 'write', `${more} rows were written`);
        }
        assert.deepEqual(await stillOpen(of), {});
      });
    }
  }

  test('a delivery on its way when "keep" is answered ends there, and none follows', async (t) => {
    if (!api) return t.skip();
    const of = await shopkeeper('underway');
    const eventType = await eventOf(of.session);
    const hook = ok(await of.session('POST', '/platform/webhooks', {
      eventType, url: `http://localhost:${receiver.address().port}/in`,
    }));
    const due = () => pool.query(
      `INSERT INTO webhook_deliveries (id, store_id, handle, subscription_id, event_id, event_type, payload, status, attempts, next_attempt_at, version)
       VALUES (?, ?, UUID(), ?, UUID(), ?, '{}', 'pending', 0, NOW() - INTERVAL 1 DAY, 1)`,
      [randomUUID(), of.storeId, hook.id, eventType],
    );
    const token = await resetLink(of.email);
    await due();
    const sending = of.session('POST', '/platform/webhook-deliveries/drain');
    await until('the receiver has it', () => hits.length === 1);
    // As the timer does every few seconds, on a machine where this takes long.
    ok(await crowd.reader('POST', '/platform/webhook-deliveries/drain'), 200);
    assert.equal(hits.length, 1, 'one on its way is not sent a second time');
    ok(await keepIt(token), 200);
    hits[0]();
    await sending;
    const state = async () => (await rows('SELECT status FROM webhook_subscriptions WHERE id = ?', [hook.id]))[0].status;
    assert.equal(await state(), 'paused');
    await due();
    await crowd.reader('POST', '/platform/webhook-deliveries/drain');
    await until('the next one is given up', async () =>
      (await count("SELECT COUNT(*) FROM webhook_deliveries WHERE subscription_id = ? AND status = 'pending'", [hook.id])) === 0);
    assert.deepEqual([hits.length, await state()], [1, 'paused']);
  });

  test('"keep" is answered at the first press, however much is being written', async (t) => {
    if (!api) return t.skip();
    for (let round = 0; round < 5; round += 1) {
      const of = await shopkeeper(`stream${round}`);
      const mates = [await colleague(of, `stream${round}-a`), await colleague(of, `stream${round}-b`)];
      const eventType = await eventOf(of.session);
      const roleId = await crowd.readyMade(of.session, 'store-administrator');
      const token = await resetLink(of.email);
      const refusals = [];
      let going = true;
      let n = 0;
      // Without waiting out a refused limit, as a script would.
      const push = async (as) => {
        while (going) {
          n += 1;
          const answers = await Promise.all([
            as('POST', '/platform/webhooks', { eventType, url: `https://late.test/${n}` }),
            as('POST', '/auth/organization/invitations', {
              email: crowd.address(`s${round}-${n}`), roleId, storeIds: [of.storeId],
            }),
            as('POST', '/auth/switch-store', { storeId: of.storeId }),
          ]);
          refusals.push(...answers.map((answer) => answer.status).filter((status) => status >= 500));
        }
      };
      const streams = [of.session, ...mates].map(push);
      await until('the writes are under way', async () =>
        (await count('SELECT COUNT(*) FROM webhook_subscriptions WHERE store_id = ?', [of.storeId])) > 3);
      const pressed = Date.now();
      const kept = await keepIt(token);
      const took = Date.now() - pressed;
      await new Promise((resolve) => setTimeout(resolve, 300));
      going = false;
      await Promise.all(streams);
      assert.equal(kept.status, 200, JSON.stringify(kept));
      assert.ok(took < 10_000, `it took ${took} ms`);
      assert.deepEqual(await stillOpen(of), {});
      t.diagnostic(`round ${round}: kept in ${took} ms after ${n} rounds of writes; ${refusals.length} of those failed`);
      assert.deepEqual(refusals, []);
    }
  });

  test('a sign-in checked before "keep" opens nothing, and does not put the old password back', async (t) => {
    if (!api) return t.skip();
    const of = await shopkeeper('rehash');
    const token = await resetLink(of.email);
    // As an account from before the cost was raised has it: signing in renews it.
    const salt = randomBytes(16).toString('hex');
    const older = `scrypt$1024$8$1$${salt}$${scryptSync(PASSWORD, salt, 64, { N: 1024, r: 8, p: 1 }).toString('hex')}`;
    const stored = async () => (await rows('SELECT password_hash AS hash FROM users WHERE id = ?', [of.userId]))[0].hash;
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [older, of.userId]);
    ok(await crowd.ask(null, 'POST', '/auth/login', { email: of.email, password: PASSWORD }), 200);
    assert.ok(![older, null].includes(await stored()), 'an ordinary sign-in renews it');
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [older, of.userId]);

    const holder = await pool.getConnection();
    let answers;
    try {
      await holder.query('START TRANSACTION');
      await holder.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [of.userId]);
      const kept = keepIt(token);
      await waitFor('"keep" waits', 1, ['users', of.userId]);
      const signIn = crowd.ask(null, 'POST', '/auth/login', { email: of.email, password: PASSWORD });
      await waitFor('the sign-in waits', 2, ['users', of.userId]);
      await holder.query('ROLLBACK');
      answers = await Promise.all([kept, signIn]);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    assert.deepEqual(answers.map((answer) => answer.status), [200, 401], JSON.stringify(answers));
    assert.equal(answers[1].cookie, undefined);
    assert.deepEqual(await stillOpen(of), {});
    const again = (password) => crowd.ask(null, 'POST', '/auth/login', { email: of.email, password });
    assert.deepEqual([(await again(PASSWORD)).status, (await again(OURS)).status], [401, 200]);
  });

  test('an invitation accepted while another link settles the same account: both seats, and the first password', async (t) => {
    if (!api) return t.skip();
    const who = await stranger('both');
    const token = async (from) => {
      const roleId = await crowd.readyMade(from.session, 'content-editor');
      ok(await from.session('POST', '/auth/organization/invitations', { email: who.email, roleId, storeIds: [from.storeId] }));
      const { data } = await crowd.reader('GET', '/dev/mail?limit=100');
      const letter = data.messages.map((entry) => JSON.stringify(entry))
        .find((text) => text.includes(who.email) && text.includes('/invitation?token='));
      return /token=([A-Za-z0-9_-]+)/.exec(letter)[1];
    };
    const [one, two] = [await shopkeeper('both-one'), await shopkeeper('both-two')];
    const tokens = [await token(one), await token(two)];
    assert.notEqual(tokens[0], tokens[1]);
    const accept = (link, password) => crowd.ask(null, 'POST', '/auth/invitations/accept', {
      token: link, password, firstName: 'Real', lastName: 'Owner',
    });

    const holder = await pool.getConnection();
    let answers;
    try {
      await holder.query('START TRANSACTION');
      await holder.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [who.userId]);
      const first = accept(tokens[0], OURS);
      await waitFor('the first link waits', 1, ['users', who.userId]);
      const second = accept(tokens[1], 'another-password-of-theirs');
      // The first has both companies already and waits for the person, so the second waits for a company.
      await waitFor('the second link waits', 2, ['users', who.userId], ['organizations', one.company], ['organizations', two.company]);
      await holder.query('ROLLBACK');
      answers = await Promise.all([first, second]);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    assert.deepEqual(answers.map((answer) => answer.status), [200, 200], JSON.stringify(answers));
    const signIn = (password) => crowd.ask(null, 'POST', '/auth/login', { email: who.email, password });
    const entered = await signIn(OURS);
    assert.ok(entered.cookie, JSON.stringify(entered));
    assert.equal((await signIn('another-password-of-theirs')).status, 401);
    const { data } = await crowd.ask(entered.cookie, 'GET', '/auth/session');
    assert.deepEqual(data.stores.map((store) => store.id).sort(), [one.storeId, two.storeId].sort());
  });

  test('letting back in: a company lost between the list and the button stays shut, and the rest is decided', async (t) => {
    if (!api) return t.skip();
    const status = async (of) =>
      Promise.all(of.hooks.map(async (id) => (await rows('SELECT status FROM webhook_subscriptions WHERE id = ?', [id]))[0].status));
    for (const lost of [0, 1]) {
      const of = await inTwoCompanies(`lost${lost}`);
      const listed = ok(await of.session('GET', '/auth/access-review'), 200);
      assert.deepEqual(listed.map((entry) => entry.id).sort(), [...of.hooks].sort());
      const answer = () => of.session('POST', '/auth/access-review', { ids: of.hooks, allow: true });
      const holder = await pool.getConnection();
      let decided;
      try {
        await holder.query('START TRANSACTION');
        await holder.query('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [of.stores[lost].company]);
        const pressed = answer();
        await waitFor('the button waits', 1, ['organizations', of.stores[lost].company]);
        await holder.query("UPDATE memberships SET status = 'paused' WHERE user_id = ? AND organization_id = ?", [
          of.userId, of.stores[lost].company,
        ]);
        await holder.query('COMMIT');
        decided = await pressed;
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
      assert.deepEqual([decided.status, decided.data], [200, { decided: 1 }], JSON.stringify(decided));
      const expected = ['active', 'active'];
      expected[lost] = 'paused';
      assert.deepEqual(await status(of), expected);

      // Nothing left that this person answers for and that waits.
      const again = await answer();
      assert.deepEqual([again.status, again.reason], [422, 'access.review.gone']);
      await pool.query("UPDATE memberships SET status = 'paused' WHERE user_id = ?", [of.userId]);
      const nowhere = await answer();
      assert.deepEqual([nowhere.status, nowhere.reason], [422, 'access.review.gone'], 'no company at all');
      assert.deepEqual(await status(of), expected);
    }
  });

  test('who else may give lasting access: apps on their own store, the platform, operators, and nobody unknown', async (t) => {
    if (!api) return t.skip();
    const of = await shopkeeper('callers');
    const other = await shopkeeper('callers-other');
    const access = new LastingAccess(new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] }));
    const as = async (caller, credential, within = { storeId: of.storeId }) => {
      const run = () => access.give(within, async () => 'given');
      const context = caller && { ...platformContext(), actorType: 'user', accessType: 'member', ...caller };
      const asked = context ? withRequestContext(credential ? withCredential(context, credential) : context, run) : run();
      return asked.catch((error) => error.status ?? error);
    };
    const session = async (userId, over = {}) => {
      const row = { id: randomUUID(), revoked_at: null, expires_at: new Date(Date.now() + 60_000), ...over };
      await pool.query(
        'INSERT INTO sessions (id, handle, user_id, refresh_token_hash, last_seen_at, expires_at, revoked_at, version) VALUES (?, ?, ?, ?, NOW(), ?, ?, 1)',
        [row.id, row.id, userId, row.id, row.expires_at, row.revoked_at],
      );
      return { sessionId: row.id };
    };
    const me = { userId: of.userId };
    const mine = await session(of.userId);
    assert.equal(await as(me, mine), 'given');
    assert.equal(await as(me, mine, { account: of.userId }), 'given');
    assert.equal(await as(me, mine, { organizationId: of.company }), 'given');
    assert.equal(await as(me, mine, { account: other.userId }), 403, 'somebody else’s account');
    assert.equal(await as(me, mine, { storeId: other.storeId }), 401, 'no seat there');
    assert.equal(await as(me, mine, { companies: [other.company, of.company] }), 'given', 'a seat in one of them');
    assert.equal(await as(me, mine, { companies: [other.company] }), 401, 'a seat in none');
    assert.equal(await as(me, mine, { companies: [of.company, 'no-such'] }), 401, 'one that is gone');
    assert.equal(await as(me, null), 401, 'a person without a session');
    assert.equal(await as(me, await session(other.userId)), 401, 'with another person’s session');
    assert.equal(await as(me, await session(of.userId, { revoked_at: new Date() })), 401, 'ended');
    assert.equal(await as(me, await session(of.userId, { expires_at: new Date(Date.now() - 1000) })), 401, 'too old');
    assert.equal(await as(null, null), 403, 'nobody said who');

    // An app, with a token that does not end by itself.
    const [appId, tokenId] = [randomUUID(), randomUUID()];
    await pool.query(
      "INSERT INTO app_installations (id, app_id, store_id, status, granted_scopes, installed_at) VALUES (?, ?, ?, 'installed', '[]', NOW())",
      [appId, appId, of.storeId],
    );
    await pool.query(
      "INSERT INTO app_tokens (id, app_id, store_id, token_type, token_hash, scopes) VALUES (?, ?, ?, 'offline', ?, '[]')",
      [tokenId, appId, of.storeId, tokenId],
    );
    const app = { actorType: 'app', appId, storeId: of.storeId };
    const shown = { appTokenId: tokenId };
    assert.equal(await as(app, shown), 'given');
    assert.equal(await as(app, null), 401, 'an app without its token');
    assert.equal(await as(app, shown, { storeId: other.storeId }), 403, 'another store');
    assert.equal(await as(app, shown, { account: of.userId }), 403, 'a person’s account');
    await pool.query("UPDATE app_installations SET status = 'paused' WHERE id = ?", [appId]);
    assert.equal(await as(app, shown), 401, 'paused');
    await pool.query("UPDATE app_installations SET status = 'installed' WHERE id = ?", [appId]);
    await pool.query('UPDATE app_tokens SET revoked_at = NOW() WHERE id = ?', [tokenId]);
    assert.equal(await as(app, shown), 401, 'the token ended');

    assert.equal(await as({ actorType: 'system', accessType: 'partner', partnerId: 'p', appId }, null), 403, 'a build server');
    assert.equal(await as(storefrontContext(of.storeId), null), 403, 'a visitor of the shop');
    assert.equal(await as(platformContext(), null), 'given', 'a job of the platform');

    // An operator has no seat, and helps a store with their own session.
    const [{ id: operator }] = await rows("SELECT id FROM users WHERE email = 'dev@acme.test'");
    for (const over of [{}, { supportSessionId: 'support-1', storeId: of.storeId }]) {
      const caller = { userId: operator, accessType: 'platform', ...over };
      assert.equal(await as(caller, await session(operator)), 'given');
      assert.equal(await as(caller, null), 401, 'an operator without a session');
      assert.equal(await as(caller, await session(operator, { revoked_at: new Date() })), 401, 'an operator signed out');
    }
  });
});
