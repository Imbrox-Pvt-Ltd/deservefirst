/**
 * Content · tests/policy.test.mjs
 * The legal pages, and why a merchant cannot invent one.
 *
 * The table, the resource and the storefront's reader have existed since this
 * module was written and nothing ever wrote a row — so `shop.refund_policy` was
 * empty in every theme and the footer link never appeared. What is tested here
 * is the part that has to stay closed: themes address these by NAME, so the set
 * of kinds and the address each lives at are the platform's decision, not a
 * merchant's, and the storefront's "unwritten means unlinked" rule has to mean
 * the same thing in the admin.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertPolicyValid,
  blankPolicy,
  isPolicyKind,
  isPolicyPublished,
  POLICY_KINDS,
  POLICY_SHAPES,
  PolicyInvalidError,
} from '../../../../dist/modules/content/domain/index.js';

const policy = (over = {}) => ({
  id: 'p1',
  policyType: 'refund',
  title: 'Refund policy',
  handle: 'refund-policy',
  body: 'Returns within 30 days.',
  version: 1,
  ...over,
});

test('the six kinds a theme can ask for are the six that exist', () => {
  assert.deepEqual([...POLICY_KINDS], [
    'refund',
    'privacy',
    'terms_of_service',
    'shipping',
    'subscription',
    'contact',
  ]);
  for (const kind of POLICY_KINDS) assert.ok(POLICY_SHAPES[kind], `${kind} has no shape`);
});

test('a kind nobody declared is refused', () => {
  // A seventh kind would be a record no theme can ever render.
  assert.equal(isPolicyKind('returns'), false);
  assert.throws(() => assertPolicyValid(policy({ policyType: 'returns' })), PolicyInvalidError);
});

test('a policy keeps the address themes and checkouts point at', () => {
  /**
   * The handle is derived, never entered. Renaming `refund-policy` would break
   * every inbound link and the checkout that references it, in exchange for
   * nothing a merchant wanted.
   */
  assert.throws(() => assertPolicyValid(policy({ handle: 'our-promise' })), PolicyInvalidError);
  assert.equal(POLICY_SHAPES.terms_of_service.handle, 'terms-of-service');
  assert.equal(POLICY_SHAPES.contact.handle, 'contact-information');
});

test('a policy needs a title', () => {
  assert.throws(() => assertPolicyValid(policy({ title: '  ' })), PolicyInvalidError);
});

test('unwritten and unlinked are the same thing', () => {
  /**
   * The storefront leaves an empty policy out of the footer rather than linking
   * to a blank page. The admin badge is derived from the same rule, so the two
   * cannot disagree about whether a merchant is done.
   */
  assert.equal(isPolicyPublished({ body: '' }), false);
  assert.equal(isPolicyPublished({ body: '   \n  ' }), false, 'whitespace is not a policy');
  assert.equal(isPolicyPublished({ body: 'Returns within 30 days.' }), true);
});

test('a store that has written nothing still has six answers', () => {
  for (const kind of POLICY_KINDS) {
    const blank = blankPolicy(kind);
    assert.equal(blank.policyType, kind);
    assert.equal(blank.body, '');
    assert.equal(blank.handle, POLICY_SHAPES[kind].handle);
    // The blank is valid apart from having no body — so the first save of a
    // policy nobody has touched does not trip the invariants.
    assert.doesNotThrow(() => assertPolicyValid({ ...blank, id: 'x', version: 0 }));
  }
});
