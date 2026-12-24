/**
 * apps/api · tests/production-safety.e2e.test.mjs
 * What a deployed API refuses: to start half-configured, to be reached from
 * other machines unasked, to show captured mail, and to call its own network.
 *
 * Against the real process, because every one of these is decided while it
 * starts. Runs its own API; skipped unless `API_TEST_URL` and `DATABASE_URL`
 * say the live suites are wanted.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, runApi, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';

const V = '2026-01';
const STORE = 'seed-store-us';
const OPERATOR = 'operator@deservefirst.test';
const PRODUCTION = {
  NODE_ENV: 'production', SESSION_SECRET: randomUUID() + randomUUID(),
  MAIL_TRANSPORT: 'disabled', SMTP_HOST: '', HOST: '',
  // Set on purpose: production has to ignore it.
  DF_WEBHOOK_ALLOW_LOOPBACK: 'true',
};
const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('stack', OWN_API_NEEDS));

const outside = Object.values(networkInterfaces()).flat().find((one) => one.family === 'IPv4' && !one.internal)?.address;
const reaches = (host, port) =>
  new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 1000 });
    const end = (answer) => { socket.destroy(); resolve(answer); };
    socket.on('connect', () => end(true)).on('error', () => end(false)).on('timeout', () => end(false));
  });

const post = (api, path, body, headers = {}) =>
  fetch(`${api.url}/${V}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}),
  });
async function signIn(api) {
  const email = 'dev@acme.test';
  const { data } = await (await post(api, '/auth/login', { email })).json();
  const signedIn = await post(api, '/auth/login', { rid: data.rid, email, password: 'a-perfectly-fine-passphrase' });
  const cookie = { cookie: /df_session=[^;]+/.exec(signedIn.headers.get('set-cookie'))[0] };
  assert.equal((await post(api, '/auth/switch-store', { storeId: STORE }, cookie)).status, 200);
  return cookie;
}

/** A subscription as an older version, or a changed DNS record, could leave it. */
async function deliverTo(api, cookie, url) {
  const pool = await createMysqlPool(api.database);
  const id = randomUUID();
  try {
    await pool.query(
      `INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, status, consecutive_failures, version)
       VALUES (?,?,?,'catalog.product.published',?,?,'active',0,1)`,
      [id, STORE, id, url, 's'.repeat(64)],
    );
    await pool.query(
      `INSERT INTO webhook_deliveries (id, store_id, handle, subscription_id, event_id, event_type, payload, status, attempts, next_attempt_at, version)
       VALUES (?,?,?,?,'e','catalog.product.published','{}','pending',0,?,1)`,
      [id, STORE, id, id, new Date(Date.now() - 60_000)],
    );
    for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((r) => setTimeout(r, 200))) {
      await post(api, '/platform/webhook-deliveries/drain', {}, cookie);
      const [[row]] = await pool.query('SELECT status, attempts, error, next_attempt_at FROM webhook_deliveries WHERE id = ?', [id]);
      if (row.attempts > 0) return row;
    }
    return assert.fail('never attempted');
  } finally {
    await pool.end();
  }
}

async function withReceiver(run) {
  const hits = [];
  const server = createServer((request, response) => { hits.push(request.url); response.end(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    return await run(server.address().port, hits);
  } finally {
    server.close();
  }
}

describe('a production API', { skip: SKIP }, () => {
  let api;
  let cookie;
  before(async () => {
    api = await startOwnApi('production', PRODUCTION);
    cookie = await signIn(api);
  });
  after(() => api?.stop());

  test('says at every start that themes may run any script, until browsers refuse', async () => {
    const warnings = (from) => from.output().split('\n').filter((line) => /any script in a theme runs/.test(line));
    for (const [settings, says] of [
      [{ DF_CSP: '', DF_CSP_ENFORCE: '' }, /^WARN .*DF_CSP_ENFORCE is not "true".*UPGRADE\.md/],
      [{ DF_CSP: 'off', DF_CSP_ENFORCE: 'true' }, /^WARN .*DF_CSP is "off"/],
      [{ DF_CSP: '', DF_CSP_ENFORCE: 'true' }, null],
      [{ NODE_ENV: 'development', MAIL_TRANSPORT: 'memory', DF_CSP: '', DF_CSP_ENFORCE: '' }, null],
    ]) {
      const started = await runApi(api.database, { ...PRODUCTION, ...settings });
      await started.stop();
      const said = warnings(started);
      assert.equal(said.length, says ? 1 : 0, `${JSON.stringify(settings)}: ${said}`);
      if (says) assert.match(said[0], says);
    }
  });

  test('listens on this machine only', async (t) => {
    assert.equal(await reaches('127.0.0.1', api.port), true);
    if (!outside) return t.skip('this machine has no other address');
    assert.equal(await reaches(outside, api.port), false);
  });

  test('an operator account cannot be taken over through captured email', async () => {
    const hash = async () => {
      const pool = await createMysqlPool(api.database);
      try {
        const [[row]] = await pool.query("SELECT password_hash FROM users WHERE id = 'seed-operator'");
        return row.password_hash;
      } finally {
        await pool.end();
      }
    };
    const before = await hash();
    assert.ok(before);
    const asked = await post(api, '/auth/forgot-password', { email: OPERATOR });
    assert.equal(asked.status, 422, 'no email is promised');
    for (const headers of [{}, { 'x-forwarded-for': '127.0.0.1' }, { host: 'localhost' }]) {
      const mailbox = await fetch(`${api.url}/${V}/dev/mail?limit=50`, { headers });
      assert.equal(mailbox.status, 404);
      assert.doesNotMatch(await mailbox.text(), /token=|reset-password/);
    }
    assert.equal(await hash(), before);
  });

  test('says email is off, to everybody alike', async () => {
    const ask = async (email) => {
      const response = await post(api, '/auth/forgot-password', { email });
      const { errors } = await response.json();
      return [response.status, errors[0].reason, errors[0].detail];
    };
    const known = await ask('dev@acme.test');
    assert.deepEqual(known.slice(0, 2), [422, 'mail.error.disabled']);
    assert.deepEqual(known, await ask('nobody@acme.test'));
  });

  test('an invitation says nothing was sent, and invites nobody', async () => {
    const email = `invited-${randomUUID()}@example.test`;
    const list = async () =>
      (await (await fetch(`${api.url}/${V}/auth/organization/users`, { headers: cookie })).json()).data;
    const role = (await list()).roles.find((entry) => entry.preset === 'blog-author');
    const response = await post(api, '/auth/organization/invitations', { email, roleId: role.id, storeIds: [STORE] }, cookie);
    assert.equal(response.status, 422);
    const { errors } = await response.json();
    assert.equal(errors[0].reason, 'mail.error.disabled');
    assert.match(errors[0].detail, /nothing was sent/);
    assert.ok(!(await list()).invitations.some((entry) => entry.email === email));
    const pool = await createMysqlPool(api.database);
    try {
      const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM users WHERE email = ?', [email]);
      assert.equal(Number(n), 0, 'no account is left behind');
    } finally {
      await pool.end();
    }
  });

  test('an unexpected failure says nothing about what failed', async () => {
    const pool = await createMysqlPool(api.database);
    try {
      await pool.query('RENAME TABLE menus TO menus_away');
      const response = await fetch(`${api.url}/${V}/content/menus`, { headers: cookie });
      assert.equal(response.status, 500);
      const { errors } = await response.json();
      assert.deepEqual(errors, [{
        code: 'internal_error', title: 'Something went wrong', detail: 'An unexpected error occurred.', status: 500,
      }]);
    } finally {
      await pool.query('RENAME TABLE menus_away TO menus');
      await pool.end();
    }
  });

  test('refuses an internal webhook address, whatever the development setting says', async () => {
    for (const url of ['http://localhost:6379/', 'https://127.0.0.1/', 'https://169.254.169.254/', 'https://db.internal/']) {
      const response = await post(api, '/platform/webhooks', { eventType: 'catalog.product.published', url }, cookie);
      assert.equal(response.status, 422, url);
      assert.equal((await response.json()).errors[0].reason, 'webhooks.error.internalAddress', url);
    }
  });

  test('does not deliver to an internal address it already had, by number or by name', async () => {
    await withReceiver(async (port, hits) => {
      for (const host of ['127.0.0.1', 'acme-us.localhost']) {
        const row = await deliverTo(api, cookie, `http://${host}:${port}/in`);
        assert.deepEqual([row.status, row.attempts, row.next_attempt_at], ['dead', 1, null], host);
        assert.match(row.error, /this server itself/);
      }
      assert.deepEqual(hits, []);
    });
  });
});

/** The same steps where they are meant to work, or the test above proves nothing. */
async function takeOver(api) {
  assert.equal((await post(api, '/auth/forgot-password', { email: OPERATOR })).status, 200);
  let token;
  // The letter follows the answer.
  for (let tries = 0; !token && tries < 40; tries++) {
    const mailbox = await fetch(`${api.url}/${V}/dev/mail?limit=50`);
    if (mailbox.status !== 200) return false;
    token = /reset-password\?token=([\w-]+)/.exec(JSON.stringify(await mailbox.json()))?.[1];
    if (!token) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(token);
  return (await post(api, '/auth/reset-password', { token, password: 'a-new-passphrase-entirely' })).status === 200;
}

test('development: the mailbox works on this machine, and webhooks reach it when told to', { skip: SKIP }, async () => {
  const api = await startOwnApi('loopback', { NODE_ENV: 'development', DF_WEBHOOK_ALLOW_LOOPBACK: 'true' });
  try {
    const cookie = await signIn(api);
    await withReceiver(async (port, hits) => {
      assert.equal((await deliverTo(api, cookie, `http://localhost:${port}/in`)).status, 'delivered');
      assert.deepEqual(hits, ['/in']);
    });
    const proxied = await fetch(`${api.url}/${V}/dev/mail`, { headers: { 'x-forwarded-for': '203.0.113.9' } });
    assert.equal(proxied.status, 404);
    for (const [origin, allowed] of [['http://localhost:5200', 'http://localhost:5200'], ['https://evil.example', null]]) {
      const read = await fetch(`${api.url}/${V}/dev/mail`, { headers: { origin } });
      assert.equal(read.headers.get('access-control-allow-origin'), allowed);
    }
    assert.equal(await takeOver(api), true);
  } finally {
    await api.stop();
  }
});

test('it does not start half-configured', { skip: SKIP }, async () => {
  for (const [change, says] of [
    [{ SESSION_SECRET: '' }, /SESSION_SECRET is not set/],
    [{ SESSION_SECRET: 'development-secret-not-for-production' }, /SESSION_SECRET is not set/],
    [{ SESSION_SECRET: 'abc' }, /SESSION_SECRET is too easy to guess[\s\S]*openssl rand -hex 32/],
    [{ SESSION_SECRET: 'change-me-to-a-secret-key' }, /SESSION_SECRET is too easy to guess/],
    [{ MAIL_TRANSPORT: '' }, /Email is not configured/],
    [{ MAIL_TRANSPORT: 'memory' }, /Email is not configured/],
    [{ NODE_ENV: '', SESSION_SECRET: '' }, /SESSION_SECRET is not set/],
    [{ NODE_ENV: '', MAIL_TRANSPORT: '' }, /Email is not configured/],
    [{ MAIL_TRANSPORT: '', SMTP_HOST: 'mail.example.test', MAIL_FROM_EMAIL: '' }, /MAIL_FROM_EMAIL/],
    [{ MAIL_TRANSPORT: '', SMTP_HOST: 'mail.example.test', MAIL_FROM_EMAIL: 'a@example.test', WEB_PUBLIC_URL: '' }, /WEB_PUBLIC_URL/],
    [{ SMTP_SECURE: 'true' }, /SMTP_SECURE is no longer used[\s\S]*SMTP_TLS/],
    [{ MAIL_TRANSPORT: '', SMTP_HOST: 'mail.example.test', SMTP_TLS: 'none', MAIL_FROM_EMAIL: 'a@example.test' }, /SMTP_TLS=none/],
    [{ NODE_ENV: 'prod' }, /NODE_ENV is "prod"/],
    [{ NODE_ENV: 'development', HOST: '0.0.0.0', MAIL_TRANSPORT: 'memory' }, /HOST is 0\.0\.0\.0/],
  ]) {
    const started = spawn(process.execPath, [join(ROOT, 'apps/api/dist/main.js')], {
      cwd: ROOT, env: { ...process.env, ...PRODUCTION, API_PORT: '0', ...change }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    for (const stream of [started.stdout, started.stderr]) stream.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => started.kill('SIGKILL'), 20_000);
    const [code] = await once(started, 'close');
    clearTimeout(timer);
    assert.match(output, says, JSON.stringify(change));
    assert.ok(code > 0, `exit ${code} for ${JSON.stringify(change)}`);
  }
});
