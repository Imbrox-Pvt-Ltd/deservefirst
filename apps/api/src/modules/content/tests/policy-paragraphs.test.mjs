/**
 * Content · tests/policy-paragraphs.test.mjs
 * A policy typed as plain text has its paragraphs, whenever it was written.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { withParagraphs } from '../../../../../../packages/contracts/dist/index.js';
import { PolicyService } from '../../../../dist/modules/content/application/index.js';
import { createDropContext, policyDrop } from '../../../../dist/storefront/domain/index.js';

const TYPED = 'Thirty days.\nUnworn only.\n\nWrite to us first.';
const READ = '<p>Thirty days.<br>Unworn only.</p><p>Write to us first.</p>';

test('lines and paragraphs are kept, and what is marked up already is left alone', () => {
  assert.equal(withParagraphs(TYPED), READ);
  assert.equal(withParagraphs(TYPED.replace(/\n/g, '\r\n')), READ);
  assert.equal(withParagraphs(READ), READ);
  assert.equal(withParagraphs(''), '');
  assert.equal(withParagraphs('<h2>Returns</h2>\nOne.\n\nTwo <b>bold</b>.\n<ul>\n<li>a</li>\n</ul>'),
    '<h2>Returns</h2><p>One.</p><p>Two <b>bold</b>.</p><ul>\n<li>a</li>\n</ul>');
  assert.equal(withParagraphs('One.<br>\nTwo.'), '<p>One.<br>\nTwo.</p>');
  assert.equal(withParagraphs('<div>One.\n\nTwo.</div>'), '<div>One.\n\nTwo.</div>');
  assert.equal(withParagraphs('One.<hr>Two.'), '<p>One.</p><hr><p>Two.</p>');
});

test('a megabyte of what looks like tags is read at once', () => {
  for (const text of ['<p '.repeat(350_000), '<p>'.repeat(350_000), '\n'.repeat(1_000_000), ' \n'.repeat(400_000) + 'x']) {
    const from = performance.now();
    withParagraphs(`${text}>`);
    assert.ok(performance.now() - from < 1500, JSON.stringify(text.slice(0, 4)));
  }
});

function shop() {
  let row = null;
  const words = {};
  const service = new PolicyService(
    {
      all: async () => (row ? [row] : []),
      findByKind: async () => row,
      insert: async (policy) => (row = policy),
      update: async (policy) => (row = policy),
    },
    { newId: () => 'p1', recordTimeline: async () => {} },
    {
      forOwner: async () => ({ ...words }),
      save: async (_id, _locale, field, value) => { words[field] = { value, outdated: false }; },
      clear: async (_id, _locale, field) => { delete words[field]; },
      markOutdated: async () => {},
    },
    async () => ['en', 'fr'],
  );
  return { service, words, store: (body) => { row = { ...row, body }; } };
}

test('saved, translated, and already stored: each is read in paragraphs', async () => {
  const { service, words, store } = shop();
  assert.equal((await service.save('refund', { version: 0, body: TYPED }, { canPublish: true })).body, READ);
  await service.saveTranslations('refund', 'fr', { body: 'Trente jours.\n\nÉcrivez-nous.<script>x()</script>' }, { canPublish: true });
  assert.equal(words.body.value, '<p>Trente jours.</p><p>Écrivez-nous.</p>');

  store(TYPED);
  words.body = { value: 'Un.\n\nDeux.', outdated: false };
  assert.equal((await service.list()).find((policy) => policy.policyType === 'refund').body, READ);
  const { source, value } = (await service.translationsFor('refund', 'fr')).entries.find(({ field }) => field === 'body');
  assert.deepEqual([source, value], [READ, '<p>Un.</p><p>Deux.</p>']);
  const drop = policyDrop({ id: 'p', policyType: 'refund', handle: 'refund-policy', title: 'Refunds', body: TYPED },
    createDropContext({ currency: 'USD', locale: 'en', baseUrl: 'https://shop.test', load: {} }));
  assert.equal(await drop.body, READ);
});
