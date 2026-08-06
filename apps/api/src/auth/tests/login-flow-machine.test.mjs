/**
 * Auth · tests/login-flow-machine.test.mjs
 * Every leg of the login state machine, including the ones that used to be
 * driven only by hand.
 *
 * These exist because a real sign-in shipped broken. `step` had come to mean
 * two things — "the step just completed" in one handler and "the step now
 * awaited" in another — so an ordinary login died with "cannot move from
 * password to password". Nothing caught it: the screens were driven as far as
 * the password FORM and the signup path was driven to the end, so the one leg
 * that was never submitted was the one that broke.
 *
 * The rule these encode: `step` is what the flow is WAITING FOR, which is also
 * what the API returns and the client renders.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LoginFlowError,
  assertAdvance,
  assertAwaiting,
} from '../../../dist/auth/domain/session.js';

const flow = (step) => ({
  rid: 'rid-1',
  step,
  email: 'ada@example.test',
  userId: null,
  returnPath: null,
  attempts: 0,
  startedAt: new Date(0),
  expiresAt: new Date(Date.now() + 60_000),
});

test('a flow waiting for a step accepts that step', () => {
  assert.doesNotThrow(() => assertAwaiting(flow('password'), 'password'));
});

test('a flow waiting for one step refuses another', () => {
  // The check whose absence let a login be answered out of order.
  assert.throws(() => assertAwaiting(flow('lookup'), 'password'), LoginFlowError);
  assert.throws(() => assertAwaiting(flow('password'), 'signup'), LoginFlowError);
});

test('the message names both steps, because a flow error is otherwise unreadable', () => {
  assert.throws(
    () => assertAwaiting(flow('lookup'), 'mfa'),
    (error) => /waiting for lookup, not mfa/.test(error.message),
  );
});

test('lookup forks to password or signup and nowhere else', () => {
  assert.doesNotThrow(() => assertAdvance('lookup', 'password', 'rid-1'));
  assert.doesNotThrow(() => assertAdvance('lookup', 'signup', 'rid-1'));

  // Straight to the end would skip the only thing that proves who they are.
  assert.throws(() => assertAdvance('lookup', 'complete', 'rid-1'), LoginFlowError);
  assert.throws(() => assertAdvance('lookup', 'store-select', 'rid-1'), LoginFlowError);
});

test('a password never advances to itself', () => {
  // The exact shipped bug, pinned.
  assert.throws(() => assertAdvance('password', 'password', 'rid-1'), LoginFlowError);
});

test('password advances to mfa or store-select', () => {
  assert.doesNotThrow(() => assertAdvance('password', 'mfa', 'rid-1'));
  assert.doesNotThrow(() => assertAdvance('password', 'store-select', 'rid-1'));
});

test('mfa cannot be skipped once a flow is waiting for it', () => {
  // The reason the transition table exists at all.
  assert.throws(() => assertAwaiting(flow('mfa'), 'store-select'), LoginFlowError);
});

test('signup and password land in the same place', () => {
  // Two endings would mean two paths to a session.
  assert.doesNotThrow(() => assertAdvance('signup', 'store-select', 'rid-1'));
  assert.doesNotThrow(() => assertAdvance('password', 'store-select', 'rid-1'));
});

test('signup cannot be reached from a flow that found an account', () => {
  // Otherwise a caller looks up an address that exists, then registers over it.
  assert.throws(() => assertAwaiting(flow('password'), 'signup'), LoginFlowError);
});

test('a complete flow goes nowhere', () => {
  for (const to of ['lookup', 'password', 'signup', 'mfa', 'store-select', 'complete']) {
    assert.throws(() => assertAdvance('complete', to, 'rid-1'), LoginFlowError, to);
  }
});

test('every step is reachable from lookup, so no state is orphaned', () => {
  const NEXT = {
    lookup: ['password', 'signup'],
    password: ['mfa', 'store-select', 'complete'],
    signup: ['store-select', 'complete'],
    mfa: ['store-select', 'complete'],
    'store-select': ['complete'],
    complete: [],
  };

  const seen = new Set(['lookup']);
  const queue = ['lookup'];
  while (queue.length) {
    for (const next of NEXT[queue.shift()]) {
      // Only follow edges the real table actually allows.
      if (seen.has(next)) continue;
      assert.doesNotThrow(() => assertAdvance(
        [...seen].find((from) => NEXT[from].includes(next)),
        next,
        'rid-1',
      ));
      seen.add(next);
      queue.push(next);
    }
  }

  assert.deepEqual(
    [...seen].sort(),
    ['complete', 'lookup', 'mfa', 'password', 'signup', 'store-select'],
  );
});
