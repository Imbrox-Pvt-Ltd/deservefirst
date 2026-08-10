/**
 * Orders · tests/request-vocabulary.test.mjs
 * The Request's status vocabulary and its refusal codes.
 *
 * **B28-STD-001 / B28-STD-002**, both standing since Batch 28.
 *
 * The first is about a list existing in three places with nothing keeping them
 * in step: the domain's union, the contract's `enum` values, and every caller
 * spelling `'submitted'` by hand. The compiler was happy with all three,
 * because each was independently correct — and a status added to one of them
 * would have been silently missing from a merchant's filters.
 *
 * The second is about a refusal being a SENTENCE. `a ${status} request cannot
 * be changed` is English assembled in a service, so the only way for a screen
 * to say it in French was to match on the words — and the words are the thing
 * most likely to be improved.
 *
 * The tests below are about the couplings rather than the values. Asserting
 * that the list contains "submitted" would pass forever and prove nothing; what
 * matters is that the three lists cannot drift apart, and that a refusal
 * carries something a machine can read.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertTransitionAllowed,
  isTerminal,
  RequestInvariantError,
  REQUEST_STATUS,
  REQUEST_STATUSES,
} from '../../../../dist/modules/orders/domain/index.js';
import { ordersManifest } from '../../../../dist/modules/orders/orders.manifest.js';
import { EN } from '../../../../../../packages/ui/dist/i18n/en.js';
import { createTranslator } from '../../../../../../packages/ui/dist/i18n/translate.js';

// ------------------------------------------------- the vocabulary (R31)

test('the status list is one list, not three copies of one', () => {
  /**
   * The coupling B28-STD-001 was about. `REQUEST_STATUSES` is derived from the
   * const object, and the contract's enum spreads it — so there is exactly one
   * place a status can be added, and adding it there reaches the manifest a
   * merchant's filters are built from.
   */
  const declared = Object.values(REQUEST_STATUS);
  assert.deepEqual([...REQUEST_STATUSES], declared, 'the array must come from the const object');

  const resource = ordersManifest.resources?.find((entry) =>
    (entry.fields ?? []).some((field) => field.name === 'status' && field.type === 'enum'),
  );
  assert.ok(resource, 'the orders manifest declares a request resource with a status enum');

  const field = resource.fields.find((entry) => entry.name === 'status' && entry.type === 'enum');
  assert.deepEqual(
    [...field.values].sort(),
    [...declared].sort(),
    'the manifest enum and the domain vocabulary must be the same set',
  );
});

test('a status nobody declared cannot be transitioned to', () => {
  /**
   * The transition table is keyed by the const, so a status added to the
   * vocabulary without a row here is a compile error rather than a runtime
   * `undefined.includes`.
   */
  for (const status of REQUEST_STATUSES) {
    assert.doesNotThrow(
      () => assertTransitionAllowed(status, status),
      `${status} must at least be allowed to stay itself`,
    );
    assert.equal(typeof isTerminal(status), 'boolean', `${status} has a row in the table`);
  }
});

test('the four terminal states really are terminal', () => {
  // Named rather than counted: "four are terminal" would still pass if the
  // wrong four were.
  const terminal = REQUEST_STATUSES.filter((status) => isTerminal(status));
  assert.deepEqual([...terminal].sort(), ['accepted', 'cancelled', 'declined', 'expired']);
});

test('an accepted request cannot be reopened', () => {
  /**
   * The rule the transition table exists for, and the reason `accepted` has an
   * empty row: reopening after acceptance is how a quoted price silently
   * changes underneath a buyer.
   */
  assert.throws(
    () => assertTransitionAllowed(REQUEST_STATUS.accepted, REQUEST_STATUS.quoted),
    (error) => error instanceof RequestInvariantError && error.field === 'status',
  );
});

// ------------------------------------------------ the refusals (R32)

test('a refusal carries a code and its values, not only a sentence', () => {
  try {
    assertTransitionAllowed(REQUEST_STATUS.accepted, REQUEST_STATUS.quoted);
    assert.fail('that transition must refuse');
  } catch (error) {
    assert.equal(error.code, 'request.status.transitionNotAllowed');
    assert.deepEqual(error.params, { from: 'accepted', to: 'quoted' });
    // The sentence survives — it is the fallback for logs and for a client
    // with no catalogue, not the contract.
    assert.match(error.message, /cannot move from accepted to quoted/);
  }
});

test('every refusal code the domain can raise has a catalogue entry', () => {
  /**
   * The check that makes the codes worth having. A code with no entry renders
   * as the raw identifier on a merchant's screen — which `translation-keys-
   * resolve` catches for keys a component asks for by literal, and cannot
   * catch for one assembled from an error at runtime.
   *
   * Read out of the domain source so a code added later is covered without
   * anybody remembering to list it here.
   */
  const source = readDomainSource();
  const codes = [...source.matchAll(/'(request\.[a-zA-Z.]+)'/g)].map((match) => match[1]);
  const declared = [...new Set(codes)].filter((code) => !code.startsWith('request.status.draft'));

  assert.ok(declared.length >= 14, `expected the refusal union to be found, got ${declared.length}`);

  const t = createTranslator({ en: EN }, 'en');
  const missing = declared.filter((code) => t(code) === code);
  assert.deepEqual(missing, [], 'these refusal codes have no English entry');
});

test('the catalogue interpolates a refusal’s parameters', () => {
  const t = createTranslator({ en: EN }, 'en');

  assert.equal(
    t('request.status.notMutable', { status: 'cancelled' }),
    'A cancelled request cannot be changed.',
  );
  assert.equal(
    t('request.status.transitionNotAllowed', { from: 'accepted', to: 'quoted' }),
    'A request cannot move from accepted to quoted.',
  );
  // A status is itself translatable, so a screen localises the parameter
  // before interpolating it rather than pasting an English word into French.
  assert.equal(t('request.status.cancelled'), 'cancelled');
});

/** The domain file's text, for the code sweep above. */
function readDomainSource() {
  const url = new URL('../domain/request.ts', import.meta.url);
  return require('node:fs').readFileSync(url, 'utf8');
}

// `require` in an ESM test file: created once, at the bottom, where it does not
// distract from the assertions.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
