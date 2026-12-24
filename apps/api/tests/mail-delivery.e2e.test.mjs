/**
 * apps/api · tests/mail-delivery.e2e.test.mjs
 * Every email the product sends, from the HTTP request to a mail server, and
 * back through the link inside it.
 *
 * The API runs as it is deployed, against a fake mail server on this machine
 * that encrypts and asks for a password.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';
import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { certificateFor, partOf, startFakeSmtp } from '../src/core/mail/tests/fake-smtp.mjs';

const V = '2026-01';
const PASSWORD = 'a-perfectly-fine-passphrase';
const LOGIN = { user: 'platform', pass: 'smtp-pass-9f3k' };
const LINKS = 'https://admin.example.test';

describe('email, end to end', { skip: OWN_API_WANTED ? false : skipNote('mail delivery', OWN_API_NEEDS) }, () => {
  let api;
  let smtp;
  let pool;
  let folder;
  let env;

  before(async () => {
    const certificate = certificateFor('localhost');
    folder = mkdtempSync(join(tmpdir(), 'mail-e2e-'));
    writeFileSync(join(folder, 'ca.pem'), certificate.cert);
    smtp = await startFakeSmtp({ certificate, login: LOGIN });
    env = {
      // As deployed: production, so nothing here leans on a development allowance.
      NODE_ENV: 'production', SESSION_SECRET: 'e2e-only-e2e-only-e2e-only-e2e-only',
      MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'localhost', SMTP_PORT: String(smtp.port), SMTP_TLS: 'starttls',
      SMTP_USERNAME: LOGIN.user, SMTP_PASSWORD: LOGIN.pass, SMTP_SEND_TIMEOUT_SECONDS: '4', SMTP_CONNECT_TIMEOUT_SECONDS: '4',
      MAIL_FROM_EMAIL: 'no-reply@shop.test', MAIL_FROM_NAME: 'DeserveFirst', WEB_PUBLIC_URL: LINKS,
      NODE_EXTRA_CA_CERTS: join(folder, 'ca.pem'),
    };
    api = await startOwnApi('mailapi', env);
    pool = await createMysqlPool(api.database);
  });
  after(async () => {
    await api?.stop();
    await smtp?.close();
    await pool?.end();
    if (folder) rmSync(folder, { recursive: true, force: true });
  });
  beforeEach(() => {
    smtp.on = {};
    smtp.messages.length = 0;
  });

  const call = async (path, body, cookie) => {
    const started = performance.now();
    const response = await fetch(`${api.url}/${V}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status, body: await response.json(), ms: performance.now() - started,
      cookie: /df_session=[^;]+/.exec(response.headers.get('set-cookie') ?? '')?.[0],
    };
  };
  const signUp = async (email) => {
    const { body } = await call('/auth/login', { email });
    return call('/auth/login', { rid: body.data.rid, newPassword: PASSWORD, firstName: 'Zoé', lastName: 'O’Neil' });
  };
  const until = async (what, check) => {
    for (const deadline = Date.now() + 15_000; Date.now() < deadline; await new Promise((r) => setTimeout(r, 50))) {
      const found = await check();
      if (found) return found;
    }
    return assert.fail(`never happened: ${what}\n${api.output()}`);
  };
  const mailTo = (address) => until(`mail to ${address}`, () => smtp.messages.find((m) => m.to.includes(address)));
  const statusOf = async (address) =>
    (await pool.query('SELECT status, error_code, sealed_content FROM mail_messages WHERE recipient = ? ORDER BY created_at DESC', [address]))[0][0];
  const linkIn = (message, path) => {
    const text = partOf(message.raw, 'text/plain');
    const found = new RegExp(`${LINKS}${path}\\?token=([\\w-]+)`).exec(text);
    assert.ok(found, text);
    assert.ok(partOf(message.raw, 'text/html').includes(found[0]));
    return found[1];
  };
  const mine = (name) => `${name}-${process.pid}-${Date.now()}@example.test`;

  test('signing up emails a confirmation link that works', async () => {
    const email = mine('new');
    assert.equal((await signUp(email)).status, 200);
    const message = await mailTo(email);
    assert.deepEqual([message.secure, message.signedIn], [true, LOGIN.user]);
    const token = linkIn(message, '/verify-email');
    assert.equal((await call('/auth/verify-email', { token, password: PASSWORD })).body.data.verified, true);
  });

  test('a reset is written in the person’s language, works, and leaves no secret behind', async () => {
    const email = mine('fr');
    await signUp(email);
    await mailTo(email);
    await pool.query("UPDATE users SET locale = 'fr-CA' WHERE email = ?", [email]);
    smtp.messages.length = 0;

    await call('/auth/forgot-password', { email });
    const message = await mailTo(email);
    assert.match(partOf(message.raw, 'text/plain'), /^Réinitialisez votre mot de passe/);
    assert.match(partOf(message.raw, 'text/html'), /<html lang="fr">/);
    const token = linkIn(message, '/reset-password');

    await until('recorded as sent', async () => (await statusOf(email)).status === 'sent');
    const [stored] = await pool.query('SELECT * FROM mail_messages');
    assert.ok(!JSON.stringify(stored).includes(token));
    for (const secret of [token, email, LOGIN.pass]) assert.ok(!api.output().includes(secret), secret);

    assert.equal((await call('/auth/reset-password', { token, password: `${PASSWORD}-2` })).body.data.reset, true);
  });

  test('a mail server that hangs slows no request, and an unknown address looks the same', async () => {
    const email = mine('slow');
    smtp.on = { greeting: 'hang' };
    const signup = await signUp(email);
    const known = await call('/auth/forgot-password', { email });
    const unknown = await call('/auth/forgot-password', { email: mine('nobody') });
    assert.ok(signup.ms < 1500 && known.ms < 1000, `${signup.ms} ${known.ms}`);
    assert.deepEqual(known.body.data, unknown.body.data);
    await until('kept for another try', async () => (await statusOf(email)).error_code === 'timeout');
    assert.equal((await statusOf(email)).status, 'pending');
  });

  test('an invitation arrives and can be accepted; a refused address is said, and can be corrected', async () => {
    const { body } = await call('/auth/login', { email: 'dev@acme.test' });
    const signedIn = await call('/auth/login', { rid: body.data.rid, email: 'dev@acme.test', password: PASSWORD });
    const switched = await call('/auth/switch-store', { storeId: 'seed-store-us' }, signedIn.cookie);
    const cookie = switched.cookie ?? signedIn.cookie;
    assert.equal(switched.status, 200, 'the seeded owner opens a store');
    const staff = async () => (await call('/auth/organization/users', undefined, cookie)).body.data;
    const roleId = (await staff()).roles.find((role) => role.preset === 'blog-author').id;
    const access = { roleId, storeIds: ['seed-store-us'] };

    const email = mine('guest');
    assert.equal((await call('/auth/organization/invitations', { email, ...access }, cookie)).status, 201);
    const token = linkIn(await mailTo(email), '/invitation');
    assert.equal((await call('/auth/invitations/accept', { token, password: PASSWORD })).status, 200);

    const refused = mine('gone');
    smtp.on = { rcpt: '550 5.1.1 no such user' };
    assert.equal((await call('/auth/organization/invitations', { email: refused, ...access }, cookie)).status, 201);
    const listed = async (address) => (await staff()).invitations.filter((entry) => entry.email === address);
    const back = await until('undelivered', async () =>
      (await listed(refused)).find((entry) => entry.status === 'undelivered'));
    assert.equal(back.rolePreset, 'blog-author', 'what was meant is kept');
    smtp.on = {};

    // Only the address is sent: the access is the one chosen the first time.
    const corrected = mine('right');
    const resend = (to, who = cookie) =>
      call(`/auth/organization/invitations/${back.membershipId}/resend`, { email: to }, who);
    assert.equal((await resend('not an address')).status, 422);
    const author = await call('/auth/login', { email });
    const guest = await call('/auth/login', { rid: author.body.data.rid, email, password: PASSWORD });
    assert.equal((await resend(corrected, guest.cookie)).status, 403, 'a writer cannot');
    assert.equal((await resend(corrected)).status, 201);
    assert.deepEqual(await listed(refused), [], 'the address that failed is no longer listed');
    const again = linkIn(await mailTo(corrected), '/invitation');
    assert.equal((await call('/auth/invitations/accept', { token: again, password: PASSWORD })).status, 200);
    const joined = (await staff()).people.find((person) => person.email === corrected);
    assert.deepEqual(joined.stores.map((store) => [store.id, store.roles[0].preset]), [['seed-store-us', 'blog-author']]);
    assert.equal((await resend(corrected)).body.errors[0].reason, 'staff.error.notWaiting');

    // The same address again is the other way to put it right.
    const full = mine('full');
    smtp.on = { rcpt: '550 5.1.1 no such user' };
    await call('/auth/organization/invitations', { email: full, ...access }, cookie);
    await until('undelivered', async () => (await listed(full))[0]?.status === 'undelivered');
    smtp.on = {};
    assert.equal((await call('/auth/organization/invitations', { email: full, ...access }, cookie)).status, 201);
    assert.deepEqual((await listed(full)).map((entry) => entry.status), ['pending']);
  });

  test('an operator, and nobody else, reads what became of each email, without what it said', async () => {
    const seat = async (address) => {
      const { body } = await call('/auth/login', { email: address });
      return (await call('/auth/login', { rid: body.data.rid, email: address, password: PASSWORD })).cookie;
    };
    const path = '/platform/mail-messages';
    const merchant = await seat('dev@acme.test');
    assert.equal((await call('/auth/switch-store', { storeId: 'seed-store-us' }, merchant)).status, 200);
    for (const cookie of [undefined, merchant]) {
      const refused = await call(path, undefined, cookie);
      assert.equal(refused.status, 403);
      assert.equal(refused.body.data, null);
    }

    const email = mine('lost');
    smtp.on = { rcpt: `550 5.1.1 no ${email} https://x.test/r?token=abc` };
    await signUp(email);
    await until('given up', async () => (await statusOf(email)).status === 'failed');

    const operator = await seat('operator@deservefirst.test');
    const failed = await call(`${path}?status=failed`, undefined, operator);
    assert.equal(failed.status, 200, JSON.stringify(failed.body));
    assert.ok(failed.body.data.every((one) => one.status === 'failed'));
    const [newest] = failed.body.data;
    const { id, createdAt, finishedAt, ...rest } = newest;
    assert.ok(id && Math.abs(Date.now() - Date.parse(createdAt)) < 60_000 && Date.parse(finishedAt));
    assert.deepEqual(rest, {
      kind: 'email-verification', status: 'failed', recipient: 'l***@example.test', attempts: 1, nextAttemptAt: null,
      failure: { code: 'rejected', detail: '550 5.1.1 no [address] [link]', responseCode: 550 },
    });

    const all = await call(`${path}?limit=100`, undefined, operator);
    assert.ok(all.body.data.some((one) => one.status === 'sent' && one.failure === null));
    const said = JSON.stringify(all.body);
    for (const secret of [email, 'token', 'sealed', 'claim', 'http', 'Confirm']) assert.ok(!said.includes(secret), secret);

    assert.equal((await call(`${path}?limit=1`, undefined, operator)).body.data.length, 1);
    assert.equal((await call(`${path}?status=lost`, undefined, operator)).status, 422);
  });

  test('the command says how far a test email got, and never the password', async () => {
    const run = (args, over = {}) =>
      new Promise((resolve) => {
        execFile(process.execPath, [join(ROOT, 'tools/platform-cli/bin/platform.mjs'), 'mail:test', ...args],
          { env: { ...process.env, ...env, ...over } },
          (error, stdout, stderr) => resolve({ code: error?.code ?? 0, said: stdout + stderr }));
      });
    const sent = await run(['ops@example.test', '--lang=fr']);
    assert.equal(sent.code, 0, sent.said);
    assert.match(sent.said, /encrypted[\s\S]*Signed in[\s\S]*accepted/);
    assert.match(partOf((await mailTo('ops@example.test')).raw, 'text/plain'), /L’envoi d’e-mails fonctionne/);

    for (const [args, over, expected] of [
      [['ops@example.test'], { SMTP_PASSWORD: 'smtp-pass-wrong' }, /auth \(server code 535\)[\s\S]*SMTP_PASSWORD/],
      [['ops@example.test'], { NODE_EXTRA_CA_CERTS: '' }, /certificate:/],
      [['ops@example.test'], { SMTP_PORT: '1' }, /connection:/],
      [['ops@example.test'], { MAIL_TRANSPORT: 'disabled' }, /MAIL_TRANSPORT=disabled/],
      [['ops@example.test'], { SMTP_HOST: '', MAIL_TRANSPORT: '' }, /SMTP_HOST is not set/],
      [['a@b.com,c@d.com'], {}, /not an email address/],
      [[], {}, /Usage/],
    ]) {
      const result = await run(args, over);
      assert.equal(result.code, 1);
      assert.match(result.said, expected);
      assert.ok(!result.said.includes('smtp-pass'), 'the password must not be printed');
    }
  });
});
