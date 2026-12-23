/**
 * Core · mail/tests/mail-queue.test.mjs
 * The queue against a real database and a real connection to the fake server:
 * retries, one copy, and what is left in the table.
 *
 * In this worktree's own schema. Skips without a DATABASE_URL.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';

import { ROOT, skipNote, worktreeDatabase } from '../../../../tests/stack.mjs';
import {
  MailQueue, MailSealer, MailSendError, Mailer, SmtpTransport, SqlMailMessageRepository, nextAttemptAt,
} from '../../../../dist/core/mail/index.js';
import { createMysqlPool, MysqlExecutor } from '../../../../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../../dist/core/query/index.js';
import { startFakeSmtp } from './fake-smtp.mjs';

const MINUTE = 60_000;
const TOKEN = 'c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0';

test('waits grow, then stop, and never pass the end of the link', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const wait = (attempts, expires = null) => {
    const next = nextAttemptAt(attempts, now, expires);
    return next && (next - now) / MINUTE;
  };
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => wait(n)), [1, 5, 15, 60, 180, null]);
  assert.equal(wait(3, new Date(+now + 10 * MINUTE)), null);
});

test('a stored message cannot be read without the secret, or moved to another row', () => {
  const content = { subject: 's', html: 'h', text: TOKEN, replyTo: null, date: '2026-01-01T00:00:00Z' };
  const sealer = new MailSealer('one');
  const sealed = sealer.seal('a', content);
  assert.ok(!Buffer.from(sealed, 'base64').includes(TOKEN));
  assert.deepEqual(sealer.open('a', sealed), content);
  assert.throws(() => sealer.open('b', sealed));
  assert.throws(() => new MailSealer('two').open('a', sealed));
});

const database = process.env.DATABASE_URL ? await worktreeDatabase('mail') : null;

describe('the mail queue', { skip: database ? false : skipNote?.('DATABASE_URL') ?? 'needs DATABASE_URL' }, () => {
  let pool;
  let query;
  let server;
  let clock;
  const logs = [];
  const failed = [];

  before(async () => {
    const { dbSync } = await import(`${ROOT}/tools/platform-cli/src/db-sync.mjs`);
    await dbSync(ROOT, { url: database, seededNext: true });
    pool = await createMysqlPool(database);
    query = new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
  });
  after(async () => {
    await server?.close();
    await pool?.end();
  });
  beforeEach(async () => {
    await server?.close();
    server = await startFakeSmtp();
    await pool.query('DELETE FROM mail_messages');
    clock = new Date('2026-08-07T12:00:00.500Z');
    logs.length = 0;
    failed.length = 0;
  });

  const transport = (over = {}) =>
    new SmtpTransport({
      host: 'localhost', port: server.port, tls: 'none', auth: null, fromName: '', fromEmail: 'no-reply@shop.test',
      connectTimeoutMs: 1000, sendTimeoutMs: 2000, ...over,
    });
  const queueWith = (deliverer = transport()) =>
    new MailQueue(new SqlMailMessageRepository(query), deliverer, new MailSealer('secret'), {
      newId: randomUUID,
      now: () => clock,
      info: (line) => logs.push(line),
      warn: (line) => logs.push(line),
      inBackground: (work) => work(),
      onFailed: async (mail) => { failed.push(mail); },
    });
  const mailerOn = (queue) =>
    new Mailer(queue, { newId: randomUUID, now: () => clock, info: (l) => logs.push(l), warn: (l) => logs.push(l) });
  const message = (over = {}) => ({
    to: 'ada@example.test', subject: 'Reset', text: `token=${TOKEN}`, html: `<a>${TOKEN}</a>`,
    metadata: { kind: 'password-reset', userId: 'u1' }, ...over,
  });
  const rows = async () => (await pool.query('SELECT * FROM mail_messages ORDER BY recipient'))[0];
  const later = (ms) => { clock = new Date(+clock + ms); };

  test('it is sent once, recorded, and its content is removed', async () => {
    const queue = queueWith();
    await mailerOn(queue).send(message());
    await queue.idle();
    await queue.tick();

    assert.equal(server.messages.length, 1);
    const [row] = await rows();
    assert.equal(row.status, 'sent');
    assert.equal(row.attempts, 1);
    assert.equal(row.sealed_content, null);
    assert.ok(row.finished_at);
    assert.ok(!logs.join().includes(TOKEN) && !logs.join().includes('ada@'), logs.join('\n'));
  });

  test('a slow server does not slow the caller, and a waiting link is unreadable', async () => {
    server.on.greeting = 'hang';
    const queue = queueWith();
    const started = performance.now();
    await mailerOn(queue).send(message());
    assert.ok(performance.now() - started < 500);
    assert.ok(!JSON.stringify(await rows()).includes(TOKEN));
    await queue.idle();
    assert.equal((await rows())[0].status, 'pending');
  });

  test('a busy server is tried again when it is due, not before, with the same id', async () => {
    let tries = 0;
    server.on.rcpt = () => ((tries += 1) < 3 ? '451 4.3.0 busy' : undefined);
    const queue = queueWith();
    await mailerOn(queue).send(message());
    await queue.idle();
    let [row] = await rows();
    assert.deepEqual([row.status, row.error_code, row.response_status], ['pending', 'deferred', 451]);

    later(MINUTE - 1000);
    await queue.tick();
    assert.equal(tries, 1, 'too early');
    later(1000);
    await queue.tick();
    assert.equal(tries, 2);
    later(5 * MINUTE);
    await queue.tick();

    [row] = await rows();
    assert.deepEqual([row.status, row.attempts, row.error_code], ['sent', 3, null]);
    assert.equal(server.messages.length, 1);
    assert.ok(server.messages[0].raw.includes(`<${row.id}@shop.test>`));
  });

  test('a refusal is final, says so once, and tells whoever asked', async () => {
    server.on.rcpt = '550 5.1.1 no such user';
    const queue = queueWith();
    await mailerOn(queue).send(message());
    await queue.idle();
    later(24 * 60 * MINUTE);
    await queue.tick();

    const [row] = await rows();
    assert.deepEqual([row.status, row.error_code, row.response_status, row.attempts], ['failed', 'rejected', 550, 1]);
    assert.equal(row.sealed_content, null);
    assert.equal(server.connections, 1);
    assert.deepEqual(failed, [{ kind: 'password-reset', metadata: { kind: 'password-reset', userId: 'u1' }, code: 'rejected' }]);
  });

  test('it gives up after six tries, or when the link has stopped working', async () => {
    server.on.mail = '421 4.3.0 busy';
    const queue = queueWith();
    const mailer = mailerOn(queue);
    await mailer.send(message({ to: 'a@example.test' }));
    await mailer.send(message({ to: 'b@example.test', expiresAt: new Date(+clock + 3 * MINUTE) }));
    await queue.idle();
    for (let i = 0; i < 8; i += 1) {
      later(181 * MINUTE);
      await queue.tick();
    }
    const [a, b] = await rows();
    assert.deepEqual([a.status, a.attempts], ['failed', 6]);
    assert.equal(b.status, 'failed');
    assert.equal(b.error_code, 'expired');
  });

  test('a message the server may have taken is never sent twice', async () => {
    server.on.body = 'drop';
    const queue = queueWith();
    await mailerOn(queue).send(message());
    await queue.idle();
    server.on.body = undefined;
    later(24 * 60 * MINUTE);
    await queue.tick();

    assert.equal((await rows())[0].error_code, 'unconfirmed');
    assert.equal(server.connections, 1);
  });

  test('two recipients are two deliveries, so one refusal repeats nothing', async () => {
    let first = true;
    server.on.rcpt = () => {
      const reply = first ? '451 busy' : undefined;
      first = false;
      return reply;
    };
    const queue = queueWith();
    await mailerOn(queue).send(message({ to: ['a@example.test', 'b@example.test'] }));
    await queue.idle();
    later(MINUTE);
    await queue.tick();
    assert.deepEqual(server.messages.flatMap((m) => m.to).sort(), ['a@example.test', 'b@example.test']);
  });

  test('several processes on one queue send each message once', async () => {
    const queues = [queueWith(), queueWith(), queueWith()];
    const repository = new SqlMailMessageRepository(query);
    const sealer = new MailSealer('secret');
    await repository.add(Array.from({ length: 25 }, (_, i) => {
      const id = randomUUID();
      const content = { subject: 's', html: 'h', text: 't', replyTo: null, date: clock.toISOString() };
      return { id, kind: 'x', recipient: `p${i}@example.test`, sealedContent: sealer.seal(id, content), metadata: {}, at: clock, expiresAt: null };
    }));
    // More than once: a deadlock leaves its message for the next minute.
    for (let i = 0; i < 3; i += 1) await Promise.all(queues.map((queue) => queue.tick()));

    const reached = server.messages.flatMap((m) => m.to);
    assert.equal(reached.length, 25);
    assert.equal(new Set(reached).size, 25);
  });

  test('after a crash: sent again if it had not started going out, and not if it had', async () => {
    const crash = (bodyStarted) => ({
      timeoutMs: 1000,
      // It never answers for the message, as a killed process would not.
      deliver: async (_mail, hooks) => {
        if (bodyStarted) await hooks.beforeBody();
        throw new Error('killed');
      },
    });
    for (const [to, bodyStarted] of [['a@example.test', false], ['b@example.test', true]]) {
      const dying = queueWith(crash(bodyStarted));
      await mailerOn(dying).send(message({ to }));
      await dying.idle();
    }
    assert.deepEqual((await rows()).map((row) => row.status), ['sending', 'sending']);

    const queue = queueWith();
    await queue.tick();
    assert.equal(server.messages.length, 0, 'the claim still stands');
    later(10 * MINUTE);
    await queue.tick();
    later(5 * MINUTE);
    await queue.tick();

    const [a, b] = await rows();
    assert.deepEqual([a.status, b.status, b.error_code], ['sent', 'failed', 'unconfirmed']);
    assert.deepEqual(server.messages.map((m) => m.to[0]), ['a@example.test']);
  });

  test('a process that lost its claim sends nothing', async () => {
    const real = transport();
    const slow = {
      timeoutMs: 1000,
      deliver: async (mail, hooks) => {
        await pool.query("UPDATE mail_messages SET claim_token = 'somebody else'");
        await real.deliver(mail, hooks);
      },
    };
    const queue = queueWith(slow);
    await mailerOn(queue).send(message());
    await queue.idle();
    assert.equal(server.messages.length, 0);
    assert.equal((await rows())[0].status, 'sending');
  });

  test('a changed SESSION_SECRET fails the message rather than sending rubbish', async () => {
    const [id, at] = [randomUUID(), clock];
    const content = { subject: 's', html: 'h', text: 't', replyTo: null, date: at.toISOString() };
    await new SqlMailMessageRepository(query).add([
      { id, kind: 'x', recipient: 'a@example.test', sealedContent: new MailSealer('old').seal(id, content), metadata: {}, at, expiresAt: null },
    ]);
    await queueWith().tick();
    assert.equal((await rows())[0].error_code, 'unreadable');
  });

  test('finished messages are removed after thirty days, waiting ones are not', async () => {
    server.on.rcpt = () => (server.messages.length === 0 ? undefined : '451 busy');
    const queue = queueWith();
    await mailerOn(queue).send(message({ to: 'a@example.test' }));
    await queue.idle();
    await mailerOn(queue).send(message({ to: 'b@example.test' }));
    await queue.idle();
    later(31 * 24 * 60 * MINUTE);
    await queue.purge();
    assert.deepEqual((await rows()).map((row) => row.recipient), ['b@example.test']);
  });

  test('a queue that cannot reach its table says so and does not throw', async () => {
    const broken = new Proxy({}, { get: () => async () => { throw Object.assign(new Error(`row ${TOKEN}`), { code: 'ER_X' }); } });
    const queue = new MailQueue(broken, transport(), new MailSealer('s'), {
      newId: randomUUID, now: () => clock, info: () => {}, warn: (l) => logs.push(l), inBackground: (w) => w(), onFailed: async () => {},
    });
    await queue.tick();
    assert.match(logs.join(), /ER_X/);
    assert.ok(!logs.join().includes(TOKEN));
    assert.ok(new MailSendError('dns', false, 'x') instanceof Error);
  });
});
