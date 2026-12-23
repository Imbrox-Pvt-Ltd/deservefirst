/**
 * Core · mail/tests/mailer.test.mjs
 * The mailer's promises: it says when it is not really sending, it never
 * swallows a failure, and it does not grow without bound.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  Mailer,
  MailRuleError,
  MemoryTransport,
  assertSendable,
  invitationTemplate,
  mailLanguage,
  createMailTransport,
  isLocalCaller,
  localOrigin,
  mailboxExists,
  normalizeRecipients,
  passwordResetTemplate,
  verifyEmailTemplate,
} from '../../../../dist/core/mail/index.js';

const ports = (sink = {}) => ({
  newId: () => `mail-${Math.abs(Math.round(Number(process.hrtime.bigint() % 1000000n)))}-${(sink.n = (sink.n ?? 0) + 1)}`,
  now: () => new Date('2026-08-07T00:00:00Z'),
  warn: (message) => ((sink.warnings ??= []).push(message)),
  info: (message) => ((sink.infos ??= []).push(message)),
});

const message = (overrides = {}) => ({
  to: 'ada@example.test',
  subject: 'Confirm your email',
  html: '<p>hello</p>',
  text: 'hello',
  ...overrides,
});

test('the memory transport announces itself once, at boot', () => {
  const sink = {};
  new Mailer(new MemoryTransport(), ports(sink));

  // The exact sentence matters: it is what somebody greps for when an email
  // never arrives.
  assert.equal(sink.warnings.length, 1);
  assert.match(sink.warnings[0], /SMTP is not configured/);
  assert.match(sink.warnings[0], /in-memory transport for local development/);
});

test('a real transport says nothing at boot', () => {
  const sink = {};
  new Mailer({ mode: 'smtp', send: async () => null }, ports(sink));
  assert.equal(sink.warnings, undefined);
});

test('a captured message is recorded and readable', async () => {
  const sink = {};
  const mailer = new Mailer(new MemoryTransport(), ports(sink));

  const delivery = await mailer.send(message());

  assert.equal(delivery.status, 'sent');
  assert.equal(delivery.transport, 'memory');
  // Null, not a fabricated id — nothing downstream may mistake a captured
  // message for a delivered one.
  assert.equal(delivery.providerMessageId, null);
  assert.deepEqual(mailer.recent().map((d) => d.id), [delivery.id]);
  assert.equal(mailer.find(delivery.id)?.subject, 'Confirm your email');
});

test('a failed send is recorded AND rethrown', async () => {
  const sink = {};
  const exploding = {
    mode: 'smtp',
    send: async () => {
      throw new Error('connection refused');
    },
  };
  const mailer = new Mailer(exploding, ports(sink));

  await assert.rejects(() => mailer.send(message()), /connection refused/);

  // Recorded, so the failure is visible; rethrown, so the caller decides what
  // it means. Swallowing it would report a verification email as sent.
  const [delivery] = mailer.recent();
  assert.equal(delivery.status, 'failed');
  assert.equal(delivery.error, 'connection refused');
});

test('the delivery log is bounded', async () => {
  const sink = {};
  const mailer = new Mailer(new MemoryTransport(), ports(sink));

  for (let i = 0; i < 260; i += 1) await mailer.send(message({ subject: `m${i}` }));

  // A long-running process holding every message body is a slow leak that only
  // shows after a week.
  assert.equal(mailer.recent(1000).length, 200);
  assert.equal(mailer.recent()[0].subject, 'm259');
});

test('a message with no text part is refused', () => {
  // Not a fallback nobody reads: it is what spam filters score.
  assert.throws(() => assertSendable(message({ text: '  ' })), MailRuleError);
  assert.throws(() => assertSendable(message({ to: '' })), MailRuleError);
  assert.throws(() => assertSendable(message({ subject: '' })), MailRuleError);
});

test('recipients are trimmed, lowercased and split on commas', () => {
  assert.deepEqual(normalizeRecipients(' Ada@Example.test , bob@example.test '), [
    'ada@example.test',
    'bob@example.test',
  ]);
});

test('real mail is queued, and neither the log nor this process keeps the link', async () => {
  const sink = {};
  const mailer = new Mailer({ mode: 'smtp', send: async () => null }, ports(sink));
  const delivery = await mailer.send(message({ text: 'https://x.test/r?token=abc', html: '<a>token=abc</a>' }));

  assert.equal(delivery.status, 'queued');
  assert.ok(!JSON.stringify([mailer.recent(), sink.infos]).includes('token=abc'));
  assert.ok(!JSON.stringify(sink.infos).includes('ada@example.test'));
});

test('one bad address refuses them all, and a subject stays on one line', async () => {
  const mailer = new Mailer(new MemoryTransport(), ports({}));
  // The sign-up form's pattern takes this, and split at the comma it is somebody else.
  await assert.rejects(mailer.send(message({ to: 'a,b@example.test' })), MailRuleError);
  await assert.rejects(mailer.send(message({ replyTo: 'a@b.com\r\nBcc: c@d.com' })), MailRuleError);
  assert.equal((await mailer.send(message({ subject: 'Hi\r\nBcc: x@y.com' }))).subject, 'Hi Bcc: x@y.com');
});

test('every template ships html AND text, and links absolutely', () => {
  const url = 'https://accounts.example.test/verify?token=abc';
  for (const template of [
    verifyEmailTemplate({ language: 'en', brand: 'DeserveFirst', url, expiresInHours: 24 }),
    passwordResetTemplate({ language: 'en', brand: 'DeserveFirst', url, expiresInMinutes: 30 }),
  ]) {
    assert.ok(template.subject.length > 0);
    assert.ok(template.text.includes(url), 'the text part must carry the link');
    assert.ok(template.html.includes(url), 'the html part must carry the link');
    // A relative URL in an email resolves against the mail client.
    assert.ok(!/href="\//.test(template.html));
  }
});

test('a reset email says that ignoring it is safe, in both parts', () => {
  const template = passwordResetTemplate({
    language: 'en',
    brand: 'DeserveFirst',
    url: 'https://x.test/r',
    expiresInMinutes: 30,
  });
  // Someone who did not ask for this needs to know nothing has happened yet.
  assert.match(template.text, /did not ask for this/);
  assert.match(template.html, /did not ask for this/);
});

test('French is written to French readers, whole, and English to everybody else', () => {
  assert.equal(mailLanguage('fr-CA'), 'fr');
  assert.equal(mailLanguage(null, 'fr'), 'fr');
  assert.equal(mailLanguage('de-DE', undefined), 'en');

  const url = 'https://x.test/r?token=abc';
  const common = { brand: 'DeserveFirst', url };
  const both = (template, input) => ['en', 'fr'].map((language) => template({ ...common, ...input, language }));
  for (const [en, fr] of [
    both(verifyEmailTemplate, { expiresInHours: 24 }),
    both(passwordResetTemplate, { expiresInMinutes: 30 }),
    both(invitationTemplate, { organizationName: 'Acme', invitedByName: null, expiresInDays: 7 }),
  ]) {
    assert.notEqual(en.subject, fr.subject);
    assert.match(en.html, /<html lang="en">/);
    assert.match(fr.html, /<html lang="fr">/);
    assert.match(fr.html, /Si le bouton ne fonctionne pas/);
    assert.ok(!/ (the|your|link|works) /i.test(fr.text), fr.text);
    assert.ok(fr.text.includes(url) && fr.html.includes(url));
  }
});

test('a name cannot put markup in the message or lines in its header', () => {
  const template = invitationTemplate({
    language: 'en', brand: 'DeserveFirst', url: 'https://x.test/i', expiresInDays: 7,
    organizationName: '<img src=x onerror="a()">', invitedByName: "Eve'\r\nBcc: x@y.com",
  });
  assert.ok(!template.html.includes('<img'));
  assert.ok(template.html.includes('&lt;img src=x onerror=&quot;a()&quot;&gt;'));
  assert.ok(!/[\r\n]/.test(template.subject));
  assert.match(template.subject, /^Eve' Bcc: x@y\.com invited you to /);
});

// --- production --------------------------------------------------------------

test('production does not start until somebody says where mail goes', () => {
  const production = (config) => createMailTransport({ env: 'production', ...config });
  for (const config of [{}, { transport: 'memory' }, { transport: 'smtp' }, { transport: 'log' }]) {
    assert.throws(() => production(config), (e) => e.name === 'MailConfigError' && /Email is not configured/.test(e.message), JSON.stringify(config));
  }
  const smtp = { smtpHost: 'mail.example.test', fromEmail: 'a@example.test', webPublicUrl: 'https://admin.example.test' };
  assert.equal(production(smtp).mode, 'smtp');
  // Off means off, whatever else is set.
  assert.equal(production({ ...smtp, transport: 'disabled' }).mode, 'disabled');
  assert.equal(production({ transport: 'disabled' }).mode, 'disabled');
});

test('with email off, every send is refused and startup says so', async () => {
  const warnings = [];
  const mailer = new Mailer(createMailTransport({ transport: 'disabled' }), {
    newId: () => 'm', now: () => new Date(), warn: (line) => warnings.push(line), info: () => {},
  });
  assert.match(warnings.join(), /EMAIL IS TURNED OFF/);
  await assert.rejects(mailer.send(message()), (e) => e.reason === 'mail.error.disabled' && e.status === 422);
  assert.throws(() => mailer.assertEnabled(), /turned off/);
});

test('the mailbox exists only where somebody said development, and nothing is sent', () => {
  assert.equal(mailboxExists('development', 'memory'), true);
  assert.equal(mailboxExists('test', 'memory'), true);
  for (const env of [undefined, '', 'production', 'staging', 'dev']) assert.equal(mailboxExists(env, 'memory'), false);
  for (const mode of ['smtp', 'disabled']) assert.equal(mailboxExists('development', mode), false);
});

test('the mailbox answers this machine, and a header cannot say otherwise', () => {
  assert.equal(isLocalCaller('127.0.0.1', undefined), true);
  assert.equal(isLocalCaller('::ffff:127.0.0.1', '::1'), true);
  assert.equal(isLocalCaller('192.168.1.9', '127.0.0.1'), false);
  assert.equal(isLocalCaller('127.0.0.1', '203.0.113.9'), false);
  assert.equal(isLocalCaller('127.0.0.1', '127.0.0.1, 203.0.113.9'), false);
  assert.equal(isLocalCaller(undefined, undefined), false);
});

test('only a page this machine served may read the mailbox from a browser', () => {
  assert.equal(localOrigin('http://localhost:5200'), 'http://localhost:5200');
  for (const origin of [undefined, 'null', 'https://evil.example', 'http://localhost.evil.example']) {
    assert.equal(localOrigin(origin), null);
  }
});
