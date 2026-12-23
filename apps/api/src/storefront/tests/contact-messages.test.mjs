/**
 * Storefront · tests/contact-messages.test.mjs
 * A visitor writes to a store: what is stored, who is emailed, what a flood
 * costs and what deleting leaves behind. Against a real database and a real
 * connection to the fake mail server.
 *
 * In this worktree's own schema. Skips without a DATABASE_URL.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';

import { ROOT, skipNote, worktreeDatabase } from '../../../tests/stack.mjs';
import {
  DisabledTransport, MailQueue, MailSealer, Mailer, SmtpTransport, SqlMailMessageRepository,
} from '../../../dist/core/mail/index.js';
import { startFakeSmtp } from '../../core/mail/tests/fake-smtp.mjs';
import { createMysqlPool, MysqlExecutor } from '../../../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../dist/core/query/index.js';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';
import { CONTACT_EMAILS_PER_HOUR, sendContactNotice } from '../../../dist/storefront/application/index.js';
import { SqlMessageStatus, SqlStorefrontSubmissions } from '../../../dist/storefront/infrastructure/index.js';

const SECRET_WORDS = 'my-private-question';
const HOUR = 60 * 60 * 1000;
const database = process.env.DATABASE_URL ? await worktreeDatabase('contact') : null;

describe('a contact message', { skip: database ? false : skipNote?.('DATABASE_URL') ?? 'needs DATABASE_URL' }, () => {
  let pool;
  let executor;
  let query;
  let server;
  let store;
  const logs = [];

  before(async () => {
    const { dbSync } = await import(`${ROOT}/tools/platform-cli/src/db-sync.mjs`);
    await dbSync(ROOT, { url: database, seededNext: true });
    pool = await createMysqlPool(database);
    executor = new MysqlExecutor({ pool });
    query = new Query(executor, mysqlDialect, { storeScopedTables: ['contact_messages'] });
  });
  after(async () => {
    await server?.close();
    await pool?.end();
  });
  beforeEach(async () => {
    await server?.close();
    server = await startFakeSmtp();
    await pool.query('DELETE FROM mail_messages');
    await pool.query('DELETE FROM contact_messages');
    logs.length = 0;
    store = {
      name: 'Journal', handle: 'journal', contactEmail: 'hello@journal.test', ownerEmail: 'owner@journal.test',
      locale: 'en-GB', timeZone: 'Asia/Tokyo',
    };
  });

  const inStore = (id, work) => withRequestContext(storefrontContext(id), work);
  const log = (line) => logs.push(line);
  const ports = { newId: randomUUID, now: () => new Date(), info: log, warn: log };
  const smtp = () =>
    new MailQueue(
      new SqlMailMessageRepository(query),
      new SmtpTransport({
        host: 'localhost', port: server.port, tls: 'none', auth: null, fromName: 'Platform',
        fromEmail: 'no-reply@platform.test', connectTimeoutMs: 1000, sendTimeoutMs: 2000,
      }),
      new MailSealer('secret'),
      { ...ports, inBackground: (work) => work(), onFailed: async () => {} },
    );

  function shop(transport = smtp(), storeId = 'store_1') {
    const mailer = new Mailer(transport, ports);
    const messages = new SqlMessageStatus(query, (id) => mailer.forget(id));
    const submissions = new SqlStorefrontSubmissions(
      null, null, null, executor, randomUUID, 'USD', mysqlDialect, query,
      (message) =>
        sendContactNotice(storeId, message, {
          storedSince: (at) => messages.storedSince(at),
          store: async () => store,
          send: (mail) => mailer.send(mail),
          brandName: () => 'Platform',
          adminUrl: () => 'https://admin.test',
          warn: log,
        }),
    );
    return {
      messages,
      write: (over = {}) =>
        inStore(storeId, () =>
          submissions.contact({
            email: 'ada@visitor.test', name: 'Ada', body: SECRET_WORDS, sourcePath: '/pages/contact', ...over,
          }),
        ),
      delivered: () => transport.idle(),
    };
  }
  const stored = async () => (await pool.query('SELECT * FROM contact_messages ORDER BY created_at'))[0];
  const queued = async () => (await pool.query('SELECT * FROM mail_messages'))[0];
  /** Headers unfolded, and both parts as the reader gets them. */
  const read = ({ raw }) => {
    const at = raw.indexOf('\r\n\r\n');
    const parts = [...raw.matchAll(/Content-Transfer-Encoding: (\S+)\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)\r\n(?=--)/g)];
    const decode = ([, how, text]) =>
      how === 'base64'
        ? Buffer.from(text, 'base64').toString()
        : how === 'quoted-printable'
          ? Buffer.from(
              text.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
              'latin1',
            ).toString()
          : text;
    return { headers: raw.slice(0, at).replace(/\r\n[ \t]+/g, ' '), body: parts.map(decode).join('\n') };
  };

  test('is stored and emailed to the contact address, answered to the visitor and never sent as them', async () => {
    const { write, delivered } = shop();
    await write();
    await delivered();

    const [row] = await stored();
    assert.deepEqual([row.status, row.email, row.source_path], ['new', 'ada@visitor.test', '/pages/contact']);
    assert.equal(server.messages.length, 1);
    const [mail] = server.messages;
    const { headers, body } = read(mail);
    assert.match(headers, /^To: hello@journal\.test$/m);
    assert.match(headers, /^Reply-To: ada@visitor\.test$/m);
    assert.match(headers, /^From: Platform <no-reply@platform\.test>$/m);
    assert.ok(!/^(From|Sender|Return-Path):.*visitor/m.test(headers), headers);
    assert.ok(body.includes(SECRET_WORDS) && body.includes(`https://admin.test/store/journal/messages/${row.id}`));
    assert.ok(body.includes('/pages/contact'));
    assert.ok(!logs.join('\n').match(/my-private|ada@|Ada/), logs.join('\n'));
  });

  test('goes to the owner without a usable contact address, and in the store’s language', async () => {
    store = { ...store, contactEmail: null, locale: 'fr' };
    const { write, delivered } = shop();
    await write();
    await delivered();
    const { headers, body } = read(server.messages[0]);
    assert.match(headers, /^To: owner@journal\.test$/m);
    assert.ok(body.includes('Nouveau message pour Journal') && body.includes('répondez à cet e-mail'), body);
  });

  test('a sign-up to the contact list is kept and not emailed', async () => {
    await shop().write({ signUp: true });
    assert.deepEqual([(await stored()).length, (await queued()).length], [1, 0]);
  });

  test('cannot add a header or markup, whatever is typed', async () => {
    const { write, delivered } = shop();
    await write({
      email: 'a@b.test\r\nBcc:victim@x.test',
      name: 'Eve\r\nBcc: victim@x.test',
      body: 'first line\n<script>alert(1)</script>\nBcc: victim@x.test',
      sourcePath: '/x\r\nBcc: victim@x.test',
    });
    await delivered();
    const { headers, body } = read(server.messages[0]);
    assert.ok(!/^(bcc|cc|reply-to):/im.test(headers), headers);
    assert.deepEqual(server.commands.filter((line) => /^RCPT/i.test(line)).length, 1);
    assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), body);
    assert.ok(body.includes('write to the address above'), body);
  });

  test('is kept when email is off, and when the queue cannot be written', async () => {
    await shop(new DisabledTransport()).write();
    await shop({ mode: 'smtp', send: async () => { throw new Error(`no room for ${SECRET_WORDS}`); } }).write({ body: 'two' });
    assert.equal((await stored()).length, 2);
    assert.ok(!logs.join('\n').includes(SECRET_WORDS), logs.join('\n'));
  });

  test('is one message after a double click, and two when the words differ', async () => {
    const { write, delivered } = shop();
    await Promise.all([write(), write(), write()]);
    await write();
    await write({ body: 'something else' });
    await delivered();
    assert.equal((await stored()).length, 2);
    assert.equal(server.messages.length, 2);

    await pool.query('UPDATE contact_messages SET created_at = ?, handle = CONCAT(handle, "x")', [new Date(Date.now() - 11 * 60_000)]);
    await write();
    assert.equal((await stored()).length, 3, 'the same words much later are a new message');
  });

  test('keeps a very long name, page and message', async () => {
    const { write } = shop(new DisabledTransport());
    await write({ name: '😀'.repeat(400), sourcePath: `/${'p'.repeat(400)}`, body: `a\u0000${'b'.repeat(9_000)}` });
    const [row] = await stored();
    assert.equal([...row.name].length, 255);
    assert.equal(row.body.length, 9_001);
  });

  test('a flood is emailed a few times and then summed up once, and stores everything', async () => {
    const { write, delivered } = shop();
    for (let n = 0; n < CONTACT_EMAILS_PER_HOUR; n += 1) await write({ body: `flood ${n}` });
    await Promise.all(Array.from({ length: 60 }, (_, n) => write({ body: `more ${n}` })));
    await delivered();

    assert.equal((await stored()).length, CONTACT_EMAILS_PER_HOUR + 60);
    const kinds = (await queued()).map((row) => row.kind);
    const floods = kinds.filter((kind) => kind === 'contact-flood').length;
    assert.equal(kinds.filter((kind) => kind === 'contact-message').length, CONTACT_EMAILS_PER_HOUR);
    // Two only if the clock hour turned during the test.
    assert.ok(floods === 1 || (floods === 2 && new Date().getMinutes() === 0), `${floods}`);
    const notice = server.messages.map(read).find(({ headers }) => /Subject: Many messages/.test(headers));
    assert.ok(notice && !/flood \d|more \d|ada@/.test(notice.body));

    // Another store is not held back by this one's flood.
    const other = shop(smtp(), 'store_2');
    await other.write();
    assert.equal((await queued()).filter((row) => row.kind === 'contact-message').length, CONTACT_EMAILS_PER_HOUR + 1);
    await other.delivered();

    await pool.query('UPDATE contact_messages SET created_at = ?', [new Date(Date.now() - HOUR - 1000)]);
    await write({ body: 'quiet again' });
    assert.equal((await queued()).filter((row) => row.kind === 'contact-message').length, CONTACT_EMAILS_PER_HOUR + 2);
    await delivered();
  });

  test('deleting takes the waiting email with it, for this store’s messages only', async () => {
    server.on.rcpt = '451 4.3.0 busy';
    const { write, delivered, messages } = shop();
    await write();
    await delivered();
    const [{ id }] = await stored();
    assert.equal((await queued())[0].status, 'pending');
    assert.equal(await inStore('store_1', () => messages.unread()), 1);
    assert.equal(await inStore('store_2', () => messages.unread()), 0);

    await assert.rejects(inStore('store_2', () => messages.remove(id)), (error) => error.status === 404);
    assert.deepEqual([(await stored()).length, (await queued()).length], [1, 1], 'another store changed nothing');

    await inStore('store_1', () => messages.remove(id));
    assert.deepEqual([(await stored()).length, (await queued()).length], [0, 0]);
    await assert.rejects(inStore('store_1', () => messages.remove(id)), (error) => error.status === 404);
  });

  test('deleting while it is being sent stops it before the text goes out', async () => {
    let release;
    let asked;
    const reached = new Promise((resolve) => { asked = resolve; });
    server.on.rcpt = () => { asked(); return new Promise((resolve) => { release = () => resolve(undefined); }); };
    const { write, delivered, messages } = shop();
    await write();
    await reached;
    await inStore('store_1', async () => messages.remove((await stored())[0].id));
    release();
    await delivered();
    assert.equal(server.messages.length, 0);
    assert.equal((await queued()).length, 0);
  });
});
