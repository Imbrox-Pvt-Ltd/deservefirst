/**
 * Payments · tests/session.test.mjs
 * The state machine that decides whether money moved.
 *
 * A payment session is owned by us and advanced by somebody else — the hardest
 * kind to get right, because the other party retries, races itself, and
 * occasionally answers twice. Every test here is a way a provider can behave
 * that must not cost a merchant goods or a customer money.
 *
 * The two that matter most: a terminal state is final, and a repeat is not a
 * conflict. Getting the first wrong lets a settled payment become a failed one
 * after the goods have shipped. Getting the second wrong fills a merchant's log
 * with errors for payments that worked.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertTransitionAllowed,
  canTransition,
  isTerminal,
  narrowRejection,
  SessionTransitionError,
  TERMINAL_STATUSES,
} from '../../../../dist/modules/payments/domain/index.js';

const ALL = ['open', 'redirected', 'pending', 'resolved', 'rejected', 'expired'];

test('a settled payment can never be undone by a later callback', async () => {
  /**
   * The one that costs real money. A provider whose workers race, or who
   * retries a stale queue entry, must not be able to turn a captured payment
   * into a failed one after a merchant has shipped against it.
   */
  for (const to of ALL) {
    if (to === 'resolved') continue;
    assert.throws(
      () => assertTransitionAllowed('resolved', to),
      SessionTransitionError,
      `resolved must not become ${to}`,
    );
  }
});

test('nothing leaves a terminal state', async () => {
  for (const from of TERMINAL_STATUSES) {
    assert.equal(isTerminal(from), true);
    for (const to of ALL) {
      if (to === from) continue;
      assert.equal(canTransition(from, to), false, `${from} -> ${to}`);
    }
  }
});

test('the same answer arriving twice is ignored, not refused', async () => {
  /**
   * Providers retry. A timeout on their side means the same `resolve` lands
   * two or three times, and treating the repeat as a conflict would report an
   * error for a payment that went through perfectly.
   */
  for (const status of ALL) {
    assert.equal(assertTransitionAllowed(status, status), 'ignore', status);
  }
});

test('two DIFFERENT answers to one question are refused loudly', async () => {
  /**
   * This is not a retry. `resolve` then `reject` means either the provider has
   * a bug or somebody is replaying callbacks, and both need a human.
   */
  assert.throws(() => assertTransitionAllowed('resolved', 'rejected'), SessionTransitionError);
  assert.throws(() => assertTransitionAllowed('rejected', 'resolved'), SessionTransitionError);
});

test('an open session may end any way it likes', async () => {
  for (const to of ['redirected', 'pending', 'resolved', 'rejected', 'expired']) {
    assert.equal(assertTransitionAllowed('open', to), 'apply', to);
  }
});

test('a customer is never bounced between redirects', async () => {
  /**
   * A loop between two provider pages is indistinguishable from a broken
   * checkout to the person stuck in it.
   */
  assert.equal(canTransition('redirected', 'redirected'), false);
  assert.throws(() => assertTransitionAllowed('redirected', 'redirected2'), SessionTransitionError);
});

test('a pending payment settles, fails or times out — it never re-opens', async () => {
  /**
   * "Not yet asked" is not somewhere a bank transfer that is already clearing
   * can return to.
   */
  assert.equal(canTransition('pending', 'open'), false);
  assert.equal(canTransition('pending', 'redirected'), false);
  for (const to of ['resolved', 'rejected', 'expired']) {
    assert.equal(assertTransitionAllowed('pending', to), 'apply', to);
  }
});

test('coming back from a redirect can land anywhere an open session can', async () => {
  for (const to of ['pending', 'resolved', 'rejected', 'expired']) {
    assert.equal(assertTransitionAllowed('redirected', to), 'apply', to);
  }
});

test('the refusal says which way round it happened', async () => {
  /**
   * A conflict on a payment is read by somebody under pressure. "Cannot
   * transition" tells them nothing; the two states tell them everything.
   */
  const error = new SessionTransitionError('resolved', 'rejected');
  assert.equal(error.status, 409);
  assert.match(error.message, /already succeeded/);
  assert.equal(error.from, 'resolved');
  assert.equal(error.to, 'rejected');
});

// ------------------------------------------------------------- rejections

test('a reason we do not know becomes a processing error, never raw', async () => {
  /**
   * A merchant reads these to decide whether to ask the customer to try again.
   * A provider's own vocabulary in that field makes the decision unanswerable.
   */
  assert.equal(narrowRejection('declined'), 'declined');
  assert.equal(narrowRejection('DECLINED'), 'declined');
  assert.equal(narrowRejection('  insufficient_funds '), 'insufficient_funds');

  for (const unknown of ['do_not_honour', '', null, undefined, 42, {}]) {
    assert.equal(narrowRejection(unknown), 'processing_error', String(unknown));
  }
});
