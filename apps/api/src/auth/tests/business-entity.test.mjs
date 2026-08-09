/**
 * Auth · tests/business-entity.test.mjs
 * The company that invoices the customer.
 *
 * An organisation trades as one or more legal entities, and a store points at
 * the one whose name belongs on its invoices. Two rules are pinned here.
 *
 * The country must be one this install offers, checked against the same list
 * every other country field uses — a free-text country reads fine on the screen
 * and is worthless to the tax and address code that later has to act on it.
 *
 * And the refusals must arrive as sentences a merchant can act on. `sentenceFor`
 * deliberately does not leak a raw rule detail, so a rule with no entry in that
 * table surfaces as "That value is not accepted" — technically a refusal and
 * practically a dead end. That is why the mapping is asserted here beside the
 * rule itself rather than trusted to stay in step.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertBusinessEntityValid,
  IdentityRuleError,
} from '../../../dist/auth/domain/identity.js';
import { sentenceFor } from '../../../dist/auth/domain/messages.js';

const entity = (over = {}) => ({ name: 'Acme Europe GmbH', countryCode: 'DE', ...over });

/** The sentence a merchant would actually read for a given refusal. */
const sentence = (input) => {
  try {
    assertBusinessEntityValid(input);
  } catch (error) {
    assert.ok(error instanceof IdentityRuleError);
    return sentenceFor(error.field, error.detail);
  }
  return null;
};

test('a complete entity is accepted', () => {
  assert.doesNotThrow(() => assertBusinessEntityValid(entity()));
});

test('a blank name is refused — it is the name that appears on invoices', () => {
  assert.throws(
    () => assertBusinessEntityValid(entity({ name: '   ' })),
    (error) => error instanceof IdentityRuleError && error.field === 'name',
  );
});

test('a name longer than the column is refused rather than silently truncated', () => {
  assert.throws(
    () => assertBusinessEntityValid(entity({ name: 'x'.repeat(256) })),
    (error) => error instanceof IdentityRuleError && error.field === 'name',
  );
  assert.doesNotThrow(() => assertBusinessEntityValid(entity({ name: 'x'.repeat(255) })));
});

test('a country this install does not offer is refused', () => {
  for (const countryCode of ['ZZ', 'germany', '', 'de ']) {
    assert.throws(
      () => assertBusinessEntityValid(entity({ countryCode })),
      (error) => error instanceof IdentityRuleError && error.field === 'countryCode',
    );
  }
});

test('every refusal reads as a sentence, not as "that value is not accepted"', () => {
  const blank = sentence(entity({ name: '  ' }));
  const long = sentence(entity({ name: 'x'.repeat(256) }));
  const country = sentence(entity({ countryCode: 'ZZ' }));

  for (const text of [blank, long, country]) {
    assert.ok(text, 'a refusal must produce a sentence');
    assert.doesNotMatch(text, /not accepted/i, `unmapped rule fell through: ${text}`);
  }

  assert.match(blank, /invoices/i);
  assert.match(country, /country/i);
});
