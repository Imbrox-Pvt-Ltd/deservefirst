/**
 * apps/api · tests/review-content.test.mjs
 * What a security review of content found, each as a test that fails until it
 * is repaired. The same over HTTP and in Chrome: review-content.probe.mjs.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanPartnerLead, partnerLeadProblem } from '@deservefirst/contracts';

import { sendContactNotice } from '../dist/storefront/application/contact-notice.js';
import { renderNotification } from '../dist/storefront/application/notification-mail.js';
import { VISITOR_SCRIPT, withFramesHeld } from '../dist/storefront/application/visitor-script.js';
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
    storedSince: async () => 1,
    store: async () => ({ name: 'S', handle: 's', contactEmail: 'stranger@elsewhere.test', ownerEmail: 'o@x.test', locale: 'en', timeZone: 'UTC' }),
    send: async (mail) => sent.push(mail),
    brandName: () => 'B', adminUrl: () => 'https://admin.test', warn: () => undefined,
  });
  assert.equal(sent.some(({ to, text }) => to === 'stranger@elsewhere.test' && text.includes('evil.test')), false);
});
