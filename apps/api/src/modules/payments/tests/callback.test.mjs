/**
 * Payments · tests/callback.test.mjs
 * Deciding whether the thing telling us a payment succeeded really is the
 * provider.
 *
 * The most dangerous surface in the platform. A callback saying "resolved"
 * turns into a merchant shipping goods, and the endpoint is reachable by
 * anybody who can guess a URL — so an unauthenticated one is a way to order
 * anything for free.
 *
 * These are written as attacks rather than as features. Each test is something
 * somebody would actually try.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  admitCallback,
  CallbackRefusedError,
} from '../../../../dist/modules/payments/domain/index.js';
import { sign } from '../../../../dist/core/webhooks/signing.js';

const SECRET = 'provider-secret';
const BODY = JSON.stringify({ status: 'resolved', reference: 'ch_123' });

const context = (overrides = {}) => ({
  session: { id: 'ps_1', providerId: 'pp_1', status: 'open' },
  provider: { id: 'pp_1', secret: SECRET },
  body: BODY,
  signature: sign(SECRET, BODY),
  ...overrides,
});

const refusal = (fn) => {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof CallbackRefusedError, `expected a refusal, got ${error}`);
    return error;
  }
  assert.fail('expected a refusal');
};

// ------------------------------------------------------------ the happy path

test('a provider that signs correctly is believed', async () => {
  assert.equal(admitCallback(context(), 'resolved'), 'apply');
});

// ------------------------------------------------------------------ attacks

test('an unsigned callback is refused', async () => {
  /**
   * The bare attack: POST to a guessed session URL and say it succeeded.
   */
  assert.equal(refusal(() => admitCallback(context({ signature: null }), 'resolved')).refusal, 'unsigned');
  assert.equal(refusal(() => admitCallback(context({ signature: '' }), 'resolved')).refusal, 'unsigned');
});

test('a signature made with the wrong secret is refused', async () => {
  const forged = sign('not-the-secret', BODY);
  assert.equal(
    refusal(() => admitCallback(context({ signature: forged }), 'resolved')).refusal,
    'bad_signature',
  );
});

test('a signature over a different body is refused', async () => {
  /**
   * Capture a legitimate callback for £1, replay it with the amount changed.
   * The signature covers the body, so it stops being valid.
   */
  const signature = sign(SECRET, JSON.stringify({ status: 'resolved', amount: 100 }));
  assert.equal(
    refusal(() => admitCallback(context({ signature }), 'resolved')).refusal,
    'bad_signature',
  );
});

test('a captured callback cannot be replayed tomorrow', async () => {
  /**
   * The signature binds a timestamp, so a valid request captured off the wire
   * expires rather than working forever.
   */
  const yesterday = new Date('2026-08-05T00:00:00.000Z');
  const stale = sign(SECRET, BODY, yesterday);

  const error = refusal(() =>
    admitCallback(context({ signature: stale, now: new Date('2026-08-06T00:00:00.000Z') }), 'resolved'),
  );
  assert.equal(error.refusal, 'stale');
});

test('one provider cannot resolve another provider’s session', async () => {
  /**
   * The attack that makes platform payment security equal to its WEAKEST
   * installed app. Provider B signs perfectly well — with its own valid
   * secret — for a session belonging to provider A.
   */
  const other = { id: 'pp_2', secret: 'other-secret' };
  const signature = sign(other.secret, BODY);

  const error = refusal(() =>
    admitCallback(context({ provider: other, signature }), 'resolved'),
  );
  assert.equal(error.refusal, 'provider_mismatch');
});

test('a session that does not exist is refused only AFTER the signature', async () => {
  /**
   * Ordering matters. Checking existence first would answer "is this a real
   * session id?" to anybody who asked, one request at a time.
   */
  const unsigned = refusal(() => admitCallback(context({ session: null, signature: null }), 'resolved'));
  assert.equal(unsigned.refusal, 'unsigned', 'an unsigned caller learns nothing about existence');

  const signed = refusal(() => admitCallback(context({ session: null }), 'resolved'));
  assert.equal(signed.refusal, 'unknown_session', 'only a proven caller is told');
});

test('a provider id nobody recognises reveals nothing', async () => {
  /**
   * There is no secret to verify against, and saying "unknown provider" would
   * confirm which ids exist.
   */
  const error = refusal(() => admitCallback(context({ provider: null }), 'resolved'));
  assert.equal(error.refusal, 'bad_signature');
});

test('every refusal answers 401, whatever the reason', async () => {
  /**
   * A 404 for a missing session and a 401 for a bad signature would let an
   * attacker enumerate sessions by watching the status code.
   */
  for (const broken of [{ signature: null }, { session: null }, { provider: null }]) {
    assert.equal(refusal(() => admitCallback(context(broken), 'resolved')).status, 401);
  }
});

// -------------------------------------------------- the state machine still applies

test('a verified provider still cannot undo a settled payment', async () => {
  /**
   * Signature and freshness say WHO is speaking. Whether what they said is
   * possible is a separate question, and this is the one that costs money.
   */
  assert.throws(
    () => admitCallback(context({ session: { id: 'ps_1', providerId: 'pp_1', status: 'resolved' } }), 'rejected'),
    (error) => error.name === 'SessionTransitionError',
  );
});

test('a retried callback is ignored rather than reported as an error', async () => {
  /**
   * Providers retry. The same `resolve` landing three times is normal, and
   * answering the second with an error would report a failure for a payment
   * that went through perfectly.
   */
  const settled = context({ session: { id: 'ps_1', providerId: 'pp_1', status: 'resolved' } });
  assert.equal(admitCallback(settled, 'resolved'), 'ignore');
});
