/**
 * Storefront · tests/notification-mail.test.mjs
 * An email in a store's own words: what a template may hold, what a visitor's
 * words can do in one, and who is told.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contactFloodTemplate, contactMessageTemplate } from '../../../dist/core/mail/index.js';
import {
  forgetContactNotice, NotificationService, renderNotification, sendContactNotice, StoreEmailService,
} from '../../../dist/storefront/application/index.js';
import { BODY_MAX, NOTIFICATIONS } from '../../../dist/storefront/domain/index.js';

const kind = NOTIFICATIONS.contact_message;
const values = {
  'shop.name': 'Tea & "Co"', 'message.received_at': '1 May 2026, 10:00', 'message.body': 'one\ntwo', 'message.page': '/pages/contact',
  'message.url': 'https://admin.test/m?a=1&b=2', 'message.can_reply': true, 'sender.name': 'Ada', 'sender.email': 'ada@visitor.test',
};
const render = (body, over = {}) =>
  renderNotification({ kind, source: { subject: 'Hello', body, ...over.source }, values: { ...values, ...over.values }, language: 'en', brand: 'Platform' });
const reasonOf = (promise) => promise.then(() => 'accepted', (error) => error.reason ?? `threw ${error}`);
/** Every line of a text once, whatever their order. */
const lines = (text) => text.split('\n\n--\n')[0].split('\n').map((line) => line.replace(/^(Open|Ouvrir)[^:]*: /, '').trim()).filter(Boolean).sort();

test('the words a store starts from are the words that are sent without it', async () => {
  for (const language of ['en', 'fr']) {
    const shared = { language, brand: 'Platform', storeName: values['shop.name'], receivedAt: values['message.received_at'] };
    for (const [canReply, page, name] of [[true, '/pages/contact', 'Ada'], [false, null, null]]) {
      const standard = contactMessageTemplate({
        ...shared, url: values['message.url'], from: { name, email: values['sender.email'] }, canReply, page, body: values['message.body'],
      });
      const { mail } = await renderNotification({
        kind, source: kind.defaults[language], language, brand: 'Platform',
        values: { ...values, 'message.can_reply': canReply, 'message.page': page, 'sender.name': name },
      });
      assert.equal(mail.subject, standard.subject);
      assert.deepEqual(lines(mail.text), lines(standard.text));
    }
    const summary = NOTIFICATIONS.contact_messages_summary;
    const standard = contactFloodTemplate({ ...shared, url: 'https://admin.test/all', limit: 10 });
    const { mail } = await renderNotification({
      kind: summary, source: summary.defaults[language], language, brand: 'Platform',
      values: { 'shop.name': shared.storeName, 'messages.limit': '10', 'messages.received_at': shared.receivedAt, 'messages.url': 'https://admin.test/all' },
    });
    assert.equal(mail.subject, standard.subject);
    assert.deepEqual(lines(mail.text), lines(standard.text));
  }
});

test('what a visitor wrote is text, wherever the template puts it', async () => {
  const nasty = '<script>alert(1)</script><img src=x onerror=alert(1)>" onmouseover="x {{ message.url }} {% if true %}';
  const { mail } = await render(
    '<p title="{{ message.body }}">{{ message.body | upcase }}</p><a href="{{ message.body }}">x</a><a href="{{ sender.name }}">y</a>',
    { values: { 'message.body': nasty, 'sender.name': 'javascript:alert(1)' } },
  );
  assert.doesNotMatch(mail.html, /<script|<img|javascript:/i);
  // Whatever attribute it was put in, it did not leave it.
  assert.doesNotMatch(mail.html.replace(/"[^"]*"/g, '""'), /<[^>]*onmouseover/i);
  assert.match(mail.html, /\{\{ message\.url \}\}|\{\{ MESSAGE\.URL \}\}/i, 'a value is not a template');
});

test('a filter cannot open an escaped character again', async () => {
  for (const filter of ['truncate: 9', 'truncatewords: 1', 'capitalize', 'downcase', 'strip', 'default: "<b>"']) {
    const { mail } = await render(`<p>{{ message.body | ${filter} }} end</p>`, { values: { 'message.body': '<i>&lt;script&gt;alert(1)' } });
    assert.doesNotMatch(mail.html, /<i>|<script/i, filter);
  }
});

test('what a store writes runs nothing either', async () => {
  const { mail, removed } = await render(
    '<p onclick="x()">Hi</p><script>x()</script><form action="https://x.test"><input></form><iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe><a href="data:text/html,x">z</a>',
  );
  assert.doesNotMatch(mail.html, /<script|<form|<input|<iframe|onclick|data:/i);
  assert.ok(removed.includes('script'));
});

test('a subject is one line, short, and never what a visitor wrote', async () => {
  const { mail } = await render('<p>x</p>', { source: { subject: 'A\r\nBcc: x@y.test {{ shop.name }}' } });
  assert.doesNotMatch(mail.subject, /[\r\n]/);
  assert.match(mail.subject, /Tea & "Co"$/);
  for (const name of ['message.body', 'sender.name', 'sender.email', 'message.page']) {
    assert.equal(await reasonOf(render('<p>x</p>', { source: { subject: `{{ ${name} }}` } })), 'notifications.error.value', name);
  }
  assert.equal(await reasonOf(render('<p>x</p>', { source: { subject: 'x'.repeat(201) } })), 'notifications.error.tooLong');
  assert.equal(await reasonOf(render('<p>x</p>', { source: { subject: '  ' } })), 'notifications.error.subject.empty');
});

test('a template has values, conditions and a few filters, and nothing else', async () => {
  const cases = {
    '{% for i in (1..99999999) %}x{% endfor %}': 'tag',
    '{%-for i in (1..9)-%}x{%-endfor-%}': 'tag',
    '{{ (1..5000000) }}': 'range',
    '{% if (1..5000000) contains 0 %}x{% endif %}y': 'range',
    '{% if shop.name == "%}\' (1..5000000) contains 0 %}x{% endif %}y': 'range',
    '{{ shop.name | default: (1 .. 9) }}': 'range',
    '{% if "a\\"" != (1..5000000) and "b\\"" %}x{% endif %}y': 'range',
    '{% assign a = 1 %}': 'tag',
    '{% render "theme" %}': 'tag',
    '{% include "theme" %}': 'tag',
    '{%liquid\nassign a = 1 %}': 'tag',
    '{% raw %}{{ x }}{% endraw %}': 'tag',
    '{% comment %}{% for %}{% endcomment %}': 'tag',
    '{% if shop.name | append: "x" %}a{% endif %}': 'tagFilter',
    '{{ shop.name | append: shop.name }}': 'filter',
    '{{ shop.name | json }}': 'filter',
    '{{ shop.secret }}': 'value',
    '{{ store.id }}': 'value',
    '{{ all_products }}': 'value',
    '{{ shop.name.constructor }}': 'value',
    '{{ shop["name"] }}': 'value',
    '{% if shop.name %}open': 'themes.problem.notClosed',
    '{{ shop.name': 'themes.problem.notClosed',
    [`${'x'.repeat(BODY_MAX)}y`]: 'tooLong',
    ['{{ shop.name }}'.repeat(101)]: 'tooManyValues',
    '<p>{% if false %}x{% endif %}</p>': 'body.empty',
  };
  for (const [body, reason] of Object.entries(cases)) {
    assert.equal(await reasonOf(render(body)), reason.includes('themes.') ? reason : `notifications.error.${reason}`, body.slice(0, 60));
  }
  const long = '{{ message.body }}'.repeat(100);
  assert.equal(await reasonOf(render(long, { values: { 'message.body': 'x'.repeat(5000) } })), 'notifications.error.rendersTooLong');
});

test('a condition cannot read what is not on the list', async () => {
  for (const name of ['shop.constructor', 'settings', 'shop.__proto__', 'message.body.constructor']) {
    const { mail } = await render(`<p>{% if ${name} %}found{% elsif shop.name.toString %}found{% else %}nothing{% endif %}</p>`);
    assert.match(mail.text, /^nothing\n\n--\n/, name);
  }
});

test('a store cannot pass its email off as the platform’s', async () => {
  const { mail } = await render('<p>Your account is locked</p><!--');
  assert.doesNotMatch(mail.html.split('Your account')[0], /Platform/, 'the heading is the store’s name');
  for (const part of [mail.html, mail.text]) assert.match(part, /wrote this email\. Platform sent it for the store/);
  const closed = await render('</td></tr></table></div><div style="display:none"><p>x</p>');
  assert.match(closed.mail.html, /<p style="[^"]*">x<\/p>(<\/div>)?<\/td><\/tr>\n<tr><td style="[^"]*">The store/, 'nor hide the line that says so');
});

// --- sending -----------------------------------------------------------------------

const message = { id: 'm1', at: new Date('2026-05-01T10:00:00Z'), name: 'Ada', email: 'ada@visitor.test', body: 'secret words', sourcePath: null };

const allConfirmed = (settings) => ({ ...settings, confirmed: async () => ({ has: () => true }) });

function sending({ settings, full = false, failFor = null } = {}) {
  const sent = [];
  const logs = [];
  const ports = {
    room: { message: async () => !full, letter: async () => true, summary: async () => true },
    store: async () => ({ name: 'Tea', handle: 'tea', contactEmail: 'Shop@tea.test', ownerEmail: 'owner@tea.test', locale: 'en', timeZone: 'UTC' }),
    send: async (mail) => { if (mail.to === failFor) throw new Error('refused'); sent.push(mail); },
    brandName: () => 'Platform', adminUrl: () => 'https://admin.test', warn: (line) => logs.push(line),
    settings: async () => settings,
  };
  return { sent, logs, go: () => sendContactNotice('store_1', message, ports) };
}

/** The service over what is stored, as the settings screen and the sending share it. */
function service({ rows = [], chosen = [], readers = [], logs = [], confirmed = async () => new Set(['shop@tea.test']) } = {}) {
  return new NotificationService({
    all: async () => rows, find: async (name) => rows.find((row) => row.name === name) ?? null, recipients: async () => chosen,
    confirmed, readers: async () => readers, store: async () => null, language: () => 'en', brandName: () => 'Platform',
    adminUrl: () => 'https://admin.test', now: () => new Date(), warn: (line) => logs.push(line),
  });
}
const person = (n) => ({ userId: `u${n}`, email: `p${n}@tea.test`, name: null });

test('switched off sends nothing, the summary included', async () => {
  const settings = await service({ rows: [{ name: 'contact_message', enabled: false, source: null, version: 0 }] }).noticeSettings();
  for (const full of [false, true]) {
    const { sent, go } = sending({ settings, full });
    await go();
    assert.deepEqual(sent, []);
  }
});

test('the store and the colleagues who may read messages now each get one letter', async () => {
  // u2 lost the right; u3 has the store's own address; u4 was never chosen.
  const settings = await service({
    chosen: ['u1', 'u2', 'u3'], readers: [person(1), { ...person(3), email: 'shop@TEA.test' }, person(4)],
  }).noticeSettings();
  const { sent, go } = sending({ settings: allConfirmed(settings) });
  await go();
  assert.deepEqual(sent.map(({ to }) => to), ['shop@tea.test', 'p1@tea.test']);
  assert.equal(sent[0].id, 'm1');
  assert.equal(new Set(sent.map(({ id }) => id)).size, 2);
  assert.ok(sent.every(({ replyTo }) => replyTo === message.email));

  const forgotten = [];
  await forgetContactNotice('m1', async (id) => forgotten.push(id));
  assert.ok(sent.every(({ id }) => forgotten.includes(id)), 'a deleted message takes back every letter about it');
});

test('one address that is refused does not cost the others theirs', async () => {
  const settings = await service({ chosen: ['u1'], readers: [person(1)] }).noticeSettings();
  const { sent, logs, go } = sending({ settings, failFor: 'shop@tea.test' });
  await go();
  assert.deepEqual(sent.map(({ to }) => to), ['p1@tea.test']);
  assert.equal(logs.length, 1);
});

test('an address nobody confirmed gets the platform’s words, and everybody does when that cannot be asked', async () => {
  const rows = [{ name: 'contact_message', enabled: true, version: 1, source: { subject: 'Own', body: '<p>Own {{ message.body }}</p>' } }];
  const readers = [person(1), person(2)];
  const run = async (confirmed) => {
    const logs = [];
    const { sent, go } = sending({ settings: await service({ rows, readers, chosen: ['u1', 'u2'], confirmed }).noticeSettings() });
    await go();
    return { got: sent.map(({ to, subject }) => [to, subject === 'Own']), sent, logs };
  };
  const mixed = await run(async () => new Set(['p1@tea.test', 'somebody@else.test']));
  assert.deepEqual(mixed.got, [['shop@tea.test', false], ['p1@tea.test', true], ['p2@tea.test', false]]);
  for (const one of [mixed.sent[0], mixed.sent[2]]) {
    assert.doesNotMatch(JSON.stringify(one), /secret words|Ada|visitor\.test|contact-form/, 'nothing the visitor typed');
    assert.equal(one.replyTo, undefined);
    assert.match(one.text, /https:\/\/admin\.test\/store\/tea\/messages\/m1/);
  }
  assert.deepEqual([/secret words/.test(mixed.sent[1].text), mixed.sent[1].replyTo], [true, message.email]);
  const failing = await run(async () => { throw new Error('no answer'); });
  assert.deepEqual(failing.got.map(([, own]) => own), [false, false, false]);
  assert.doesNotMatch(JSON.stringify(failing.sent), /secret words/);
});

test('a picture stays only at an https address', async () => {
  const { mail, removed } = await render('<p>x</p><img src="http://a.test/1.png"><img src="/2.png"><img src="https://a.test/3.png" alt="three">');
  assert.deepEqual([...mail.html.matchAll(/<img [^>]*src="([^"]*)"/g)].map(([, src]) => src), ['https://a.test/3.png']);
  assert.ok(removed.includes('img'));
});

// --- the store's address -------------------------------------------------------------

/** One store's record of its link, in memory. */
function storeEmail({ contactEmail = 'Shop@tea.test', wait = 0, start = '2026-05-01T10:00:00Z' } = {}) {
  const state = { store: { name: 'Tea\r\n<b>' + 'x'.repeat(200), contactEmail, locale: 'en' }, now: new Date(start), record: null, sent: [], made: 0 };
  state.service = new StoreEmailService({
    read: async () => state.record,
    put: async (record) => { state.record = { ...record, confirmedAt: null }; },
    confirm: async (hash, email, at) => {
      if (state.record?.tokenHash !== hash || state.record.email !== email || state.record.confirmedAt) return false;
      state.record = { ...state.record, confirmedAt: at };
      return true;
    },
    store: async () => state.store, language: () => 'en', brandName: () => 'Platform',
    secret: () => { const token = `t${(state.made += 1)}`; return { token, hash: `#${token}`, expiresAt: new Date(state.now.getTime() + 24 * 3_600_000), hours: 24 }; },
    hash: (token) => `#${token}`, link: (token) => `https://admin.test/confirm-store-email?token=${token}`,
    wait: async () => wait, assertMail: () => {}, send: async (mail) => { state.sent.push(mail); }, now: () => state.now,
  });
  return state;
}

test('a link confirms once, in time, for the address it was sent to', async () => {
  const state = storeEmail();
  await state.service.ask();
  assert.equal(state.sent[0].to, 'shop@tea.test');
  assert.equal(JSON.stringify(state.record).includes('"t1"'), false, 'only the hash is kept');
  assert.equal((await state.service.look('t1')).email, 'shop@tea.test');
  assert.equal(await state.service.confirmed('shop@tea.test'), null, 'looking confirms nothing');
  assert.equal(await reasonOf(state.service.confirm('other')), 'auth.link.invalid');

  await state.service.ask();
  assert.equal(await reasonOf(state.service.confirm('t1')), 'auth.link.invalid', 'a newer link ends the older');
  await state.service.confirm('t2');
  assert.equal(await state.service.confirmed('SHOP@tea.test'), 'shop@tea.test');
  assert.equal(await reasonOf(state.service.confirm('t2')), 'auth.link.used');
  assert.equal(await reasonOf(state.service.ask()), 'notifications.error.confirmed');
  assert.equal(await state.service.confirmed('new@tea.test'), null, 'another address is unconfirmed');

  const late = storeEmail();
  await late.service.ask();
  late.now = new Date(late.now.getTime() + 24 * 3_600_000);
  assert.equal(await reasonOf(late.service.confirm('t1')), 'auth.link.expired');
  const moved = storeEmail();
  await moved.service.ask();
  moved.store.contactEmail = 'new@tea.test';
  assert.equal(await reasonOf(moved.service.confirm('t1')), 'auth.link.invalid');
});

test('the letter with the link has the store’s name and nothing else of its own, and has a limit', async () => {
  const state = storeEmail();
  await state.service.ask();
  const [{ subject, html, text }] = state.sent;
  assert.doesNotMatch(subject, /[\r\n]/);
  assert.ok(subject.length < 130, subject);
  assert.doesNotMatch(html, /<b>/);
  assert.match(text, /not your store, ignore/);
  const busy = storeEmail({ wait: 61 });
  assert.equal(await reasonOf(busy.service.ask()), 'mail.error.tooMany');
  assert.deepEqual([busy.sent, busy.record], [[], null]);
  assert.equal(await reasonOf(storeEmail({ contactEmail: null }).service.ask()), 'notifications.error.noEmail');
});

test('the store’s words are sent, and the standard ones where they fail', async () => {
  const logs = [];
  const rows = [
    { name: 'contact_message', enabled: true, version: 2, source: { subject: 'Post for {{ shop.name }}', body: '<p>{{ message.body }}!</p>' } },
    { name: 'contact_messages_summary', enabled: true, version: 1, source: { subject: 'x', body: '{% for %}' } },
  ];
  const settings = await service({ rows, logs }).noticeSettings();
  const own = sending({ settings });
  await own.go();
  assert.equal(own.sent[0].subject, 'Post for Tea');
  assert.match(own.sent[0].text, /^secret words!\n/);

  const flood = sending({ settings, full: true });
  await flood.go();
  assert.match(flood.sent[0].subject, /^Many messages for Tea/);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /secret/);
});
