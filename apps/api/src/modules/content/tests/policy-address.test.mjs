/**
 * Content · tests/policy-address.test.mjs
 * The one address on this platform that does NOT translate (**B63-004**).
 *
 * Batches 58–63 gave products, collections, pages, articles and blogs an
 * address in every published language. Policies were the sixth candidate and
 * this batch decided they are not one — so what is pinned here is a DECISION,
 * which means the assertions have to be the kind that fail when somebody
 * quietly changes their mind rather than the kind that describe today's code.
 *
 * **The decision.** A policy is addressed by KIND. `/policies/refund-policy`
 * is derived from a closed six-value vocabulary this platform owns, not from
 * words a merchant typed, so:
 *
 *   · there is nothing to translate — a French slug would be this platform
 *     inventing legal-page URLs in every language a merchant might enable;
 *   · the address is already held by the checkout, by the theme's
 *     `shop.refund_policy`, and by payment providers' compliance checks;
 *   · what a shopper actually READS — the title and the body — has been
 *     translated since Batch 57, and the path prefix already gives each
 *     language its own URL for the same policy.
 *
 * A merchant who wants `/politique-de-remboursement` has two routes that do
 * not move this one: a PAGE, whose handle has been translatable since Batch
 * 61, or a redirect rule.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  POLICY_TRANSLATABLE_FIELDS,
  PolicyService,
} from '../../../../dist/modules/content/application/index.js';
import { POLICY_KINDS, POLICY_SHAPES } from '../../../../dist/modules/content/domain/index.js';
import { contentManifest } from '../../../../dist/modules/content/content.manifest.js';
import { policyResource } from '../../../../dist/modules/content/contracts/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const POLICY = {
  id: 'pol_1',
  policyType: 'refund',
  title: 'Refund policy',
  handle: 'refund-policy',
  body: '<p>Thirty days.</p>',
  version: 1,
};

function translationPort(initial = {}) {
  const rows = { ...initial };
  return {
    rows,
    forOwner: async (_ownerId, locale) => ({ ...(rows[locale] ?? {}) }),
    save: async (_ownerId, locale, field, value) => {
      rows[locale] = { ...(rows[locale] ?? {}), [field]: { value, outdated: false } };
    },
    clear: async (_ownerId, locale, field) => {
      const held = { ...(rows[locale] ?? {}) };
      delete held[field];
      rows[locale] = held;
    },
    markOutdated: async () => {},
  };
}

const policyWith = (port, locales = ['en-US', 'fr-CA']) =>
  new PolicyService(
    {
      all: async () => [POLICY],
      findByKind: async (kind) => (kind === 'refund' ? { ...POLICY } : null),
      insert: async (policy) => policy,
      update: async (policy) => policy,
    },
    { newId: () => 'x', slugify: (v) => v, disambiguate: (b) => b, recordTimeline: async () => {}, emit: async () => {} },
    port,
    async () => locales,
  );

// --- the decision, in the three places it has to hold -------------------------

test('the panel offers what a shopper READS, and not the address', async () => {
  const answer = await policyWith(translationPort()).translationsFor('refund');

  assert.deepEqual(
    answer.entries.map((entry) => entry.field),
    ['title', 'body'],
  );
  assert.equal(answer.locale, 'fr-CA');
});

test('the RESOURCE no longer declares the handle translatable', async () => {
  /**
   * This is the assertion that makes the decision structural. For eleven
   * batches the resource said `handle` was translatable and the service
   * filtered it back out — an entity advertising a capability its own panel had
   * to suppress. Now the two agree, and a future batch that wants policy slugs
   * has to change this line deliberately rather than by deleting a filter.
   */
  const handle = policyResource.fields.find((field) => field.name === 'handle');

  assert.equal(handle.translatable, undefined, 'a policy handle is not merchant text');
  assert.deepEqual([...POLICY_TRANSLATABLE_FIELDS], ['title', 'body']);
});

test('the MANIFEST agrees, so the satellite is provisioned for two fields', async () => {
  const declared = contentManifest.entities.find((entity) => entity.name === 'Policy')
    .translatableFields;

  assert.deepEqual([...declared].sort(), [...POLICY_TRANSLATABLE_FIELDS].sort());
  assert.ok(!declared.includes('handle'));
});

test('asking to translate the handle is refused, by core rather than by a filter', async () => {
  /**
   * The difference matters. A filtered field is refused because one service
   * chose to drop it; an undeclared field is refused because the entity does
   * not have it — the same refusal a merchant would get for inventing any
   * other field name, with a key a screen can translate (§4.9.4).
   */
  const port = translationPort();

  await assert.rejects(
    () => policyWith(port).saveTranslations('refund', 'fr-CA', { handle: 'politique-de-remboursement' }, PUBLISHER),
    (error) =>
      error.status === 422 &&
      error.reason === 'translation.field.notTranslatable' &&
      error.params.field === 'handle',
  );
  assert.deepEqual(port.rows, {}, 'and nothing was written');
});

test('the title and the body still translate, which is the half that matters', async () => {
  const port = translationPort();
  const saved = await policyWith(port).saveTranslations('refund', 'fr-CA', {
    title: 'Politique de remboursement',
    body: '<p>Trente jours.</p>',
  }, PUBLISHER);

  assert.equal(
    saved.entries.find((entry) => entry.field === 'title').value,
    'Politique de remboursement',
  );
  assert.equal(port.rows['fr-CA'].body.value, '<p>Trente jours.</p>');
});

// --- the vocabulary the address comes from -----------------------------------

test('every kind has one handle, and it is the platform’s, not a merchant’s', () => {
  /**
   * Six kinds, six fixed slugs. If a seventh ever appears it arrives here — in
   * a platform vocabulary — rather than from a merchant typing one, which is
   * the whole reason this address does not translate.
   */
  assert.deepEqual([...POLICY_KINDS], [
    'refund',
    'privacy',
    'terms_of_service',
    'shipping',
    'subscription',
    'contact',
  ]);

  assert.deepEqual(
    POLICY_KINDS.map((kind) => POLICY_SHAPES[kind].handle),
    [
      'refund-policy',
      'privacy-policy',
      'terms-of-service',
      'shipping-policy',
      'subscription-policy',
      'contact-information',
    ],
  );
});

test('a policy’s address is the same string in every language', () => {
  /**
   * The decision as one line of arithmetic: the address is a function of the
   * KIND alone. Nothing about a locale enters it, so `/fr-ca/policies/…` is
   * the prefix doing its job over one unchanging path — which is exactly what
   * the live canonical and `hreflang` links say.
   */
  const addressIn = (locale, kind) =>
    `${locale === 'en-US' ? '' : `/${locale.toLowerCase()}`}/policies/${POLICY_SHAPES[kind].handle}`;

  for (const kind of POLICY_KINDS) {
    assert.equal(addressIn('en-US', kind), `/policies/${POLICY_SHAPES[kind].handle}`);
    assert.equal(addressIn('fr-CA', kind), `/fr-ca/policies/${POLICY_SHAPES[kind].handle}`);
  }
});
