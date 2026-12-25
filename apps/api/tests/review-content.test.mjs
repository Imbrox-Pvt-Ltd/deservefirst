/**
 * apps/api · tests/review-content.test.mjs
 * What a security review of content found, each as a test that failed before it
 * was repaired. The same over HTTP and in Chrome: review-content.probe.mjs.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanPartnerLead, partnerLeadProblem } from '@deservefirst/contracts';

import { sendContactNotice } from '../dist/storefront/application/contact-notice.js';
import { renderNotification } from '../dist/storefront/application/notification-mail.js';
import { VISITOR_SCRIPT } from '../dist/storefront/application/visitor-script.js';
import { withFramesHeld } from '../dist/storefront/domain/held-frames.js';
import { lineFinder } from '../dist/storefront/domain/line-at.js';
import { lintTemplate } from '../dist/storefront/domain/template-lint.js';
import { findForeignNames } from '../dist/storefront/domain/theme-compat.js';
import { createThemeEngine, defaultContext } from '../dist/storefront/engine/index.js';
import { NOTIFICATIONS } from '../dist/storefront/domain/notifications.js';

const values = {
  'shop.name': 'S', 'message.body': 'b', 'message.received_at': 'now', 'message.page': '/', 'message.url': 'https://x.test/',
  'message.can_reply': true, 'sender.name': 'Vi', 'sender.email': 'v@x.test',
};
const render = (body) =>
  renderNotification({ kind: NOTIFICATIONS.contact_message, source: { subject: 's', body }, values, language: 'en', brand: 'B' });
const timed = async (work) => {
  const from = performance.now();
  await work().catch(() => undefined);
  return performance.now() - from;
};

test('a template that is far too long is refused before it is parsed', async () => {
  const ms = await timed(() => render('{{a}}'.repeat(100_000)));
  assert.ok(ms < 250, `500 KB kept the whole process busy for ${Math.round(ms)} ms`);
});

test('a template cannot make a list of millions', async () => {
  await assert.rejects(render('{% if (1..1000000) contains 0 %}x{% endif %}y'), 'a range is work that its length does not show');
});

test('a pixel’s frame is not told the whole address of the page', () => {
  assert.match(VISITOR_SCRIPT.body, /referrerpolicy|referrerPolicy/, 'document.referrer in the frame has the query that `clean` takes out');
});

for (const frame of [
  '<iframe title="a > b" src="https://film.test/"></iframe>',
  '<iframe src=" https://film.test/"></iframe>',
  '<iframe src="&#104;ttps://film.test/"></iframe>',
  '<iframe src="\\\\film.test/"></iframe>',
  '<iframe/src="https://film.test/"></iframe>',
  '<iframe data-note=\' src="//\' src="https://film.test/"></iframe>',
]) {
  test(`waits for an answer: ${frame}`, () => {
    assert.doesNotMatch(withFramesHeld(frame), /(?<!data-df-)src=["\s]*(?:https?:|&#104;ttps:|\\\\)/);
  });
}

test('a lead’s address cannot add receivers to the operator’s email', () => {
  const lead = cleanPartnerLead('pos', {
    firstName: 'A', lastName: 'B', email: 'ceo%40bank.test?bcc=me@evil.test', businessName: 'C',
    website: 'https://a.test/', countryCode: 'FR', opportunity: 'unknown',
  });
  assert.equal(partnerLeadProblem('pos', lead)?.field, 'email');
});

test('an address nobody confirmed is not sent what a visitor typed', async () => {
  const sent = [];
  await sendContactNotice('store', { id: 'm1', email: 'v@x.test', name: 'V', body: 'Sign in at https://evil.test', sourcePath: '/', at: new Date() }, {
    settings: async () => ({ enabled: true, recipients: async () => [], confirmed: async () => new Set(), words: async () => null }),
    room: { message: async () => true, letter: async () => true, summary: async () => true },
    store: async () => ({ name: 'S', handle: 's', contactEmail: 'stranger@elsewhere.test', ownerEmail: 'o@x.test', locale: 'en', timeZone: 'UTC' }),
    send: async (mail) => sent.push(mail),
    brandName: () => 'B', adminUrl: () => 'https://admin.test', warn: () => undefined,
  });
  assert.equal(sent.some(({ to, text }) => to === 'stranger@elsewhere.test' && text.includes('evil.test')), false);
  assert.equal(sent.length, 1, 'it is still told');
});

test('counting lines costs what the text is long, for every reader of theme files', () => {
  const engine = createThemeEngine(defaultContext());
  const map = { filters: { old: 'new' }, objects: {}, tags: {} };
  const many = (one) => Array.from({ length: 40_000 }, (_, n) => one(n)).join('\n');
  for (const [name, work] of [
    ['analyse', () => engine.analyse('a.liquid', many(() => '{{ a }}'))],
    ['problemsIn', () => engine.problemsIn('a.liquid', many((n) => `{% render 's${n}' %}`), () => false)],
    ['lintTemplate, text', () => lintTemplate('a.liquid', many(() => '{{ post.title }}'))],
    ['lintTemplate, script', () => lintTemplate('a.liquid', many(() => '<script>'))],
    ['lintTemplate, append', () => lintTemplate('a.liquid', many((n) => `{% assign a${n} = a${n} | append: b %}`))],
    ['findForeignNames', () => findForeignNames('a.liquid', many(() => '{{ a | old }}'), map)],
  ]) {
    const from = performance.now();
    work();
    const ms = performance.now() - from;
    assert.ok(ms < 1500, `${name} took ${Math.round(ms)} ms`);
  }
  const lineAt = lineFinder('a\nb\n\nc');
  assert.deepEqual([0, 1, 2, 4, 5, 99].map(lineAt), [1, 1, 2, 3, 4, 4]);
});
