/**
 * Core · mail/tests/smtp-transport.test.mjs
 * One delivery against a mail server that behaves, and against ones that do not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { MailSendError, SmtpTransport, headerText, mailbox, maskedAddress, redactReply } from '../../../../dist/core/mail/index.js';
import { certificateFor, partOf, startFakeSmtp } from './fake-smtp.mjs';

const LOGIN = { user: 'platform', pass: 'a password with spaces' };
const TOKEN = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4';
let certificate;
const open = [];

before(() => {
  certificate = certificateFor('localhost');
});
after(async () => {
  for (const server of open) await server.close();
});

const fake = async (options = {}) => {
  const server = await startFakeSmtp({ certificate, ...options });
  open.push(server);
  return server;
};

const transport = (server, over = {}, trust = { ca: certificate.cert }) =>
  new SmtpTransport(
    {
      host: 'localhost', port: server.port, tls: 'starttls', auth: null, fromName: 'DeserveFirst',
      fromEmail: 'no-reply@shop.test', connectTimeoutMs: 1500, sendTimeoutMs: 3000, ...over,
    },
    trust,
  );

const mail = (over = {}) => ({
  id: 'mail-1', to: 'ada@example.test', subject: 'Réinitialisez', replyTo: null,
  text: `Bonjour\n\nhttps://x.test/r?token=${TOKEN}\n`, html: `<p>Bonjour <a href="https://x.test/r?token=${TOKEN}">é</a></p>`,
  date: new Date('2026-08-07T00:00:00Z'), ...over,
});

const failure = async (promise) => {
  const error = await promise.then(() => assert.fail('it was sent'), (e) => e);
  assert.ok(error instanceof MailSendError, String(error));
  assert.ok(!error.message.includes(TOKEN), 'a link must not reach a log');
  return { code: error.code, permanent: error.permanent, reply: error.responseCode };
};

test('it encrypts, signs in and delivers both parts with a stable id', async () => {
  const server = await fake({ login: LOGIN });
  const steps = [];
  await transport(server, { auth: LOGIN }).deliver(mail(), { onStep: (step) => steps.push(step) });

  assert.deepEqual(steps, ['connected', 'authenticated', 'accepted']);
  const [message] = server.messages;
  assert.equal(message.secure, true);
  assert.equal(message.signedIn, LOGIN.user);
  assert.deepEqual(message.to, ['ada@example.test']);
  assert.match(message.raw, /^Message-ID: <mail-1@shop\.test>/im);
  assert.match(message.raw, /^From: DeserveFirst <no-reply@shop\.test>/m);
  assert.match(message.raw, /^Auto-Submitted: auto-generated/m);
  assert.ok(partOf(message.raw, 'text/plain').includes(`token=${TOKEN}`));
  assert.ok(partOf(message.raw, 'text/html').includes('>é</a>'));
  assert.ok(!server.commands.slice(0, server.commands.indexOf('STARTTLS')).includes('AUTH'));
});

test('it also works encrypted from the first byte, and plain where that is allowed', async () => {
  const implicit = await fake({ implicit: true });
  await transport(implicit, { tls: 'implicit' }).deliver(mail());
  assert.equal(implicit.messages[0].secure, true);

  const plain = await fake({ certificate: undefined });
  await transport(plain, { tls: 'none' }).deliver(mail());
  assert.equal(plain.messages[0].secure, false);
});

test('a certificate nobody vouches for, or for another name, is refused for good', async () => {
  const refused = { code: 'certificate', permanent: true, reply: null };
  for (const implicit of [false, true]) {
    const server = await fake({ implicit });
    const tls = implicit ? 'implicit' : 'starttls';
    assert.deepEqual(await failure(transport(server, { tls }, {}).deliver(mail())), refused);
    assert.deepEqual(await failure(transport(server, { tls, host: '127.0.0.1' }).deliver(mail())), refused);
    assert.equal(server.messages.length, 0);
  }

  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  try {
    assert.deepEqual(await failure(transport(await fake(), {}, {}).deliver(mail())), refused);
  } finally {
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  }
});

test('a server without encryption gets neither the password nor the message', async () => {
  const server = await fake({ certificate: undefined, login: LOGIN });
  const error = await failure(transport(server, { auth: LOGIN }).deliver(mail()));
  assert.deepEqual(error, { code: 'tls', permanent: true, reply: 502 });
  assert.ok(!server.commands.includes('AUTH'));
});

test('a refused login is final, and its reply is not repeated', async () => {
  const server = await fake({ login: LOGIN });
  const wrong = transport(server, { auth: { ...LOGIN, pass: 'wrong' } }).deliver(mail());
  const error = await wrong.catch((e) => e);
  assert.deepEqual([error.code, error.permanent, error.responseCode], ['auth', true, 535]);
  assert.equal(error.message, 'The server answered 535.');

  server.on.auth = '454 4.7.0 try later';
  assert.equal((await failure(transport(server, { auth: LOGIN }).deliver(mail()))).permanent, false);
});

test('4xx may be tried again and 5xx may not, at every step', async () => {
  for (const step of ['mail', 'rcpt', 'data', 'body']) {
    const server = await fake({ on: { [step]: `451 4.3.0 busy https://x.test/r?token=${TOKEN}` } });
    assert.deepEqual(await failure(transport(server).deliver(mail())), { code: 'deferred', permanent: false, reply: 451 }, step);
    server.on[step] = `550 5.7.1 refused ${TOKEN}`;
    assert.deepEqual(await failure(transport(server).deliver(mail())), { code: 'rejected', permanent: true, reply: 550 }, step);
    assert.equal(server.messages.length, 0);
  }
});

test('silence ends in a timeout, at every step before the message', async () => {
  for (const step of ['greeting', 'starttls', 'mail', 'data']) {
    const server = await fake({ on: { [step]: 'hang' } });
    const quick = transport(server, { connectTimeoutMs: 300, sendTimeoutMs: 600 });
    const error = await failure(quick.deliver(mail()));
    assert.equal(error.permanent, false, step);
    assert.equal(error.code, 'timeout', step);
  }
});

test('a dropped connection may be tried again only while the message had not gone out', async () => {
  for (const step of ['greeting', 'starttls', 'mail', 'data']) {
    const server = await fake({ on: { [step]: 'drop' } });
    assert.equal((await failure(transport(server).deliver(mail()))).permanent, false, step);
  }
  for (const answer of ['drop', 'hang']) {
    const server = await fake({ on: { body: answer } });
    const error = await failure(transport(server, { sendTimeoutMs: 800 }).deliver(mail()));
    assert.deepEqual(error, { code: 'unconfirmed', permanent: true, reply: null }, answer);
  }
});

test('nobody listening is temporary', async () => {
  const server = await startFakeSmtp();
  await server.close();
  assert.deepEqual(await failure(transport(server).deliver(mail())), { code: 'connection', permanent: false, reply: null });
});

test('when the start of a delivery cannot be recorded, nothing is sent', async () => {
  const server = await fake();
  const beforeBody = async () => { throw new Error('database gone'); };
  assert.equal((await failure(transport(server).deliver(mail(), { beforeBody }))).permanent, false);
  assert.equal(server.messages.length, 0);
});

test('no name, subject or address can add a header or a recipient', async () => {
  const server = await fake();
  const evil = 'Ada\r\nBcc: victim@example.test\r\n\r\nbody';
  await transport(server, { fromName: evil }).deliver(mail({ subject: evil }));
  const [message] = server.messages;
  const headers = message.raw.split('\r\n\r\n')[0];
  assert.ok(!/^Bcc:/im.test(headers), headers);
  assert.deepEqual(message.to, ['ada@example.test']);

  assert.equal(headerText('a\r\nBcc: b\u0000\u2028c\u202ed'), 'a Bcc: b c d');
  for (const address of [
    'a@b.com\r\nBcc: c@d.com', 'a@b.com\nRCPT TO:<c@d.com>', 'a@b.com,c@d.com', 'a@b.com c@d.com',
    '<a@b.com>', 'Ada <a@b.com>', '"a@b.com"@c.com', 'a(x)@b.com', 'a@b.com(x)', 'a;b@c.com', 'a:b@c.com',
    'a@b', 'a@@b.com', '@b.com', 'a@', '.a@b.com', 'a..b@c.com', 'a@[127.0.0.1]', 'a@127.0.0.1', 'a@b%2ecom',
    `${'a'.repeat(65)}@b.com`, '',
  ]) {
    assert.equal(mailbox(address), null, JSON.stringify(address));
  }
  assert.equal(mailbox(' o\'brien+shop@Mail.Example.com '), 'o\'brien+shop@mail.example.com');
  assert.equal(mailbox('zoé@bücher.example'), 'zoé@xn--bcher-kva.example');
});

test('what a server says is stored without links, addresses or secrets', () => {
  assert.equal(
    redactReply(`554 spam: https://x.test/r?token=${TOKEN}\r\nfor ada@example.test id ${TOKEN}`),
    '554 spam: [link] for [address] id [removed]',
  );
});

test('an endless answer is read only as far as it is kept, and no token is cut in two', () => {
  const long = redactReply(`554 no: ${`${TOKEN} `.repeat(40_000)}`);
  assert.match(long, /^554 no: \[removed\] /);
  assert.doesNotMatch(long, /Zm9v/);
  assert.equal(redactReply('x'.repeat(1_000_000)), '');
});

test('an address is shown to an operator without saying whose it is', () => {
  assert.deepEqual(['ada@example.test', 'a@b.com', 'nonsense'].map(maskedAddress), ['a***@example.test', '***@b.com', '***']);
});
