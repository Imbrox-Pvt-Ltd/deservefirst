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
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { ROOT, skipNote, worktreeDatabase } from '../../../tests/stack.mjs';
import {
  DisabledTransport, MailQueue, MailSealer, Mailer, SmtpTransport, SqlMailMessageRepository,
} from '../../../dist/core/mail/index.js';
import { startFakeSmtp, within } from '../../core/mail/tests/fake-smtp.mjs';
import { createMysqlPool, MysqlExecutor } from '../../../dist/core/database/mysql-executor.js';
import { createToolkitPorts } from '../../../dist/core/entity-toolkit/index.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../dist/core/query/index.js';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';
import { narrowByPartnerRole, READY_MADE_ROLES } from '../../../dist/auth/domain/index.js';
import { messagesController } from '../../../dist/storefront/api/messages.controller.js';
import { contactMessageResource } from '../../../dist/storefront/contracts/index.js';
import { RateLimiter, MemoryTokenBucketStore } from '../../../dist/core/rate-limit/rate-limiter.js';
import { CONTACT_EMAILS_PER_HOUR, noticeRoom, sendContactNotice } from '../../../dist/storefront/application/index.js';
import { SqlMessageStatus, SqlStorefrontSubmissions, SqlSubscribers } from '../../../dist/storefront/infrastructure/index.js';

const SECRET_WORDS = 'my-private-question';
const HOUR = 60 * 60 * 1000;
const database = process.env.DATABASE_URL ? await worktreeDatabase('contact') : null;

describe('a contact message', { skip: database ? false : skipNote?.('DATABASE_URL') ?? 'needs DATABASE_URL' }, () => {
  let pool;
  let executor;
  let query;
  let server;
  let store;
  let clock;
  let limiter;
  let confirmed;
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
    await pool.query('DELETE FROM stores_timeline');
    logs.length = 0;
    clock = 0;
    limiter = new RateLimiter(new MemoryTokenBucketStore(), () => Date.now() + clock);
    confirmed = ['hello@journal.test', 'owner@journal.test'];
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
        host: '127.0.0.1', port: server.port, tls: 'none', auth: null, fromName: 'Platform',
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
          room: noticeRoom(limiter, storeId),
          settings: async () => ({ enabled: true, recipients: async () => [], confirmed: async () => new Set(confirmed), words: async () => null }),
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
    store = { ...store, contactEmail: null };
    const other = shop(smtp(), 'store_2');
    await other.write();
    assert.equal((await queued()).filter((row) => row.kind === 'contact-message').length, CONTACT_EMAILS_PER_HOUR + 1);
    await other.delivered();

    clock = HOUR;
    await write({ body: 'quiet again' });
    assert.equal((await queued()).filter((row) => row.kind === 'contact-message').length, CONTACT_EMAILS_PER_HOUR + 2);
    await delivered();
  });

  test('deleting messages, or another store, does not buy an address more letters', async () => {
    const { write, delivered, messages } = shop();
    for (let n = 0; n < CONTACT_EMAILS_PER_HOUR; n += 1) await write({ body: `first ${n}` });
    await delivered();
    for (const { id } of await stored()) await inStore('store_1', () => messages.remove(id));
    for (let n = 0; n < 5; n += 1) await write({ body: `again ${n}` });
    const elsewhere = shop(smtp(), 'store_2');
    for (let n = 0; n < 5; n += 1) await elsewhere.write({ body: `there ${n}` });
    await Promise.all([delivered(), elsewhere.delivered()]);
    const subjects = server.messages.map((mail) => /^Subject: (\w+)/m.exec(read(mail).headers)[1]);
    assert.equal(subjects.filter((word) => word === 'New').length, CONTACT_EMAILS_PER_HOUR);
    assert.equal(subjects.filter((word) => word === 'Many').length, 2, 'each store says once that there are more');
  });

  test('an address nobody confirmed learns that a message waits, and nothing of the visitor', async () => {
    confirmed = [];
    for (const [locale, words] of [['en', 'A message is waiting'], ['fr', 'Un message attend']]) {
      store = { ...store, locale };
      const { write, delivered } = shop();
      await write({ body: `${SECRET_WORDS} ${locale}` });
      await delivered();
      const { headers, body } = read(server.messages.at(-1));
      assert.doesNotMatch(headers, /^Reply-To:/m);
      assert.doesNotMatch(headers + body, /my-private|ada@|Ada|pages\/contact/);
      assert.ok(body.includes(words) && body.includes('https://admin.test/store/journal/messages/'), body);
    }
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
    await within(10_000, 'no letter got as far as its recipient', reached);
    await inStore('store_1', async () => messages.remove((await stored())[0].id));
    release();
    await delivered();
    assert.equal(server.messages.length, 0);
    assert.equal((await queued()).length, 0);
  });

  const subscribers = () =>
    new SqlSubscribers(query, createToolkitPorts({
      executor, events: { emit: async () => {} }, dialect: mysqlDialect, ownerEntity: 'Store', ownerTable: 'stores',
    }));
  const file = async (storeId, language = 'en') => {
    const pieces = await inStore(storeId, () => subscribers().export(storefrontContext(storeId), language));
    const read = [];
    // Outside the request's scope, as it is when the file is being sent.
    for await (const piece of pieces) read.push(piece);
    return read;
  };

  test('a sign-up is a subscriber once, and not a message: no email, not unread, no part of a flood', async () => {
    const { write, messages } = shop();
    const signUp = { signUp: true, name: null, body: 'Joined' };
    await Promise.all([write({ ...signUp, email: 'Ada@visitor.test' }), write(signUp)]);
    await write({ ...signUp, body: 'Joined again' });
    const rows = await stored();
    assert.deepEqual(
      rows.map((row) => [row.status, row.email, row.source_path]),
      [['subscribed', 'ada@visitor.test', '/pages/contact']],
    );
    assert.equal((await queued()).length, 0);
    assert.equal(await inStore('store_1', () => messages.unread()), 0);
    await assert.rejects(inStore('store_1', () => messages.setStatus(rows[0].id, 'read')), (error) => error.status === 404);
  });

  test('sign-ups stored as messages become subscribers, one for an address, and none is lost', async () => {
    const add = (id, storeId, email, body, at, name = null) =>
      pool.query(
        'INSERT INTO contact_messages (id, store_id, email, name, body, status, version, created_at) VALUES (?,?,?,?,?,?,1,?)',
        [id, storeId, email, name, body, 'new', new Date(at)],
      );
    await add('b', 's1', 'ada@visitor.test', 'Inscription à la newsletter', 2000);
    await add('a', 's1', 'Ada@visitor.test', 'Newsletter sign-up', 1000);
    await add('c', 's1', 'ada@visitor.test', 'Newsletter sign-up', 3000);
    await add('d', 's2', 'ada@visitor.test', 'Newsletter sign-up', 4000);
    await add('e', 's1', 'ada@visitor.test', 'Newsletter sign-up, how do I leave?', 5000);
    await add('f', 's1', 'bob@visitor.test', 'Newsletter sign-up', 6000, 'Bob');
    // Folio was reworded. An address left before its shop upgraded says the old
    // words, and one left after, the words the theme sends today.
    for (const [locale, was] of [['en.default', 'Newsletter sign-up'], ['fr', 'Inscription à la newsletter']]) {
      const theme = JSON.parse(readFileSync(`${ROOT}/tools/platform-cli/blog-theme/locales/${locale}.json`, 'utf8'));
      assert.notEqual(theme.newsletter.message, was);
      await add(`${locale}-was`, 's3', `${locale}-was@x.test`, was, 1000);
      await add(`${locale}-now`, 's3', `${locale}-now@x.test`, theme.newsletter.message, 1000);
    }
    const sql = readFileSync(`${ROOT}/migrations/0018_contact_messages_subscribers.sql`, 'utf8').replace(/^--.*$/gm, '');
    for (const statement of sql.split(';').filter((part) => part.trim())) await pool.query(statement);

    const [folio] = await pool.query("SELECT status FROM contact_messages WHERE store_id = 's3'");
    assert.deepEqual(folio.map((row) => row.status), Array(4).fill('subscribed'), 'every wording the theme has had');
    await pool.query("DELETE FROM contact_messages WHERE store_id = 's3'");

    const rows = await stored();
    assert.equal(rows.length, 6, 'no row is removed');
    const seen = (status) => rows.filter((row) => row.status === status && !row.deleted_at).map((row) => row.id);
    assert.deepEqual(seen('subscribed'), ['a', 'd'], 'the first of each address, in each store');
    assert.deepEqual(seen('new'), ['e', 'f'], 'words somebody wrote stay messages');

    const { messages, write } = shop(new DisabledTransport(), 's1');
    await write({ signUp: true, email: 'ada@visitor.test' });
    assert.equal((await stored()).length, 6, 'signing up again adds nothing');
    await inStore('s1', () => messages.remove('a'));
    assert.deepEqual((await stored()).map((row) => row.id), ['d', 'e', 'f'], 'every sign-up of the address is erased');
  });

  test('the migration lets whoever runs the store or the organisation go on deleting, and nobody else', async () => {
    const READ = 'store.messages.read';
    const MANAGE = 'store.messages.manage';
    const roles = {
      administrator: [READ, 'store.staff.manage'],
      owner: ['organization.users.manage', READ],
      reader: ['store.read', READ],
      runsWithoutMessages: ['store.staff.manage'],
      hasItAlready: [READ, 'store.staff.manage', MANAGE],
    };
    await pool.query("DELETE FROM roles WHERE organization_id = 'org_messages'");
    for (const [name, permissions] of Object.entries(roles)) {
      await pool.query('INSERT INTO roles (id, organization_id, name, permissions) VALUES (?,?,?,?)', [
        `messages_${name}`, 'org_messages', name, JSON.stringify(permissions),
      ]);
    }
    const sql = readFileSync(`${ROOT}/migrations/0019_contact_messages_manage.sql`, 'utf8').replace(/^--.*$/gm, '');
    for (const statement of sql.split(';').filter((part) => part.trim())) await pool.query(statement);

    const [rows] = await pool.query("SELECT name, permissions FROM roles WHERE organization_id = 'org_messages'");
    const after = Object.fromEntries(
      rows.map((row) => [row.name, typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions]),
    );
    assert.deepEqual(after, {
      ...roles,
      administrator: [...roles.administrator, MANAGE],
      owner: [...roles.owner, MANAGE],
    });
  });

  test('the export is this store’s, in pieces, safe in a spreadsheet and recorded first', async () => {
    const many = Array.from({ length: 1201 }, (_, n) => [
      `s${n}`, 'store_1', n === 0 ? '=cmd|x@y.test' : `p${n}@x.test`, 'x', 'subscribed', n === 1 ? '/a,"b"' : null, 1,
      // Many share a moment, so a page can end between two of them.
      new Date(1_700_000_000_000 + Math.floor(n / 400) * 1000),
    ]);
    await pool.query(
      'INSERT INTO contact_messages (id, store_id, email, body, status, source_path, version, created_at) VALUES ?', [many],
    );
    await shop(new DisabledTransport(), 'store_2').write({ signUp: true, email: 'other@store.test' });
    await shop(new DisabledTransport()).write();

    const pieces = await file('store_1');
    assert.equal(pieces.length, 4, 'a heading and three pages');
    const lines = pieces.join('').trimEnd().split('\r\n');
    assert.equal(lines[0], '\uFEFF"Email","Subscribed (UTC)","Page"');
    assert.equal(new Set(lines.slice(1).map((line) => line.split(',')[0])).size, 1201);
    const text = lines.join('\n');
    assert.ok(text.includes(`"'=cmd|x@y.test"`) && text.includes('"/a,""b"""'));
    assert.ok(!text.includes('other@store.test') && !text.includes(SECRET_WORDS) && !text.includes('ada@'));
    assert.match((await file('store_1', 'fr'))[0], /Adresse e-mail/);

    const [history] = await pool.query('SELECT store_id, owner_id FROM stores_timeline');
    assert.deepEqual(history.map((row) => [row.store_id, row.owner_id]), [['store_1', 'store_1'], ['store_1', 'store_1']]);
    assert.ok(await inStore('store_1', () => subscribers().lastExport('store_1')));
    assert.equal(await inStore('store_2', () => subscribers().lastExport('store_2')), null);

    const unrecorded = new SqlSubscribers(query, { recordTimeline: async () => { throw new Error('full'); } });
    await assert.rejects(inStore('store_1', () => unrecorded.export(storefrontContext('store_1'), 'en')), /full/);
  });
});

test('deleting and exporting need more than reading, and no ready-made role has either', () => {
  const needs = Object.fromEntries(
    messagesController({}, {}).routes.map((route) => [`${route.method} ${route.path}`, route.permission]),
  );
  assert.deepEqual(needs, {
    'GET /contact-messages/unread': 'store.messages.read',
    'GET /contact-messages/subscribers/last-export': 'store.messages.read',
    'GET /contact-messages/subscribers.csv': 'store.messages.manage',
    'DELETE /contact-messages/:id': 'store.messages.manage',
    'PATCH /contact-messages/:id': 'store.messages.read',
  });
  assert.equal(contactMessageResource.permissions.write, 'store.messages.manage');
  assert.equal(contactMessageResource.permissions.delete, 'store.messages.manage');

  // Whoever runs the store reads its messages; the two writers do not.
  for (const role of READY_MADE_ROLES.filter(({ permissions }) => permissions !== 'store')) {
    assert.ok(!role.permissions.some((key) => key.startsWith('store.messages')), role.name);
  }
  assert.deepEqual(narrowByPartnerRole('member', ['store.messages.read', 'store.messages.manage']), ['store.messages.read']);
});
