/**
 * Auth · tests/verification.test.mjs
 * The rules that make a verification link safe: it burns, it expires, and the
 * token never exists at rest.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TOKEN_TTL_SECONDS,
  checkRedeemable,
  expiryFor,
  hashToken,
  redemptionMessage,
  tokensMatch,
  verificationUrl,
} from '../../../dist/auth/domain/index.js';

const NOW = new Date('2026-08-07T12:00:00Z');

const token = (overrides = {}) => ({
  id: 't1',
  userId: 'u1',
  purpose: 'email-verification',
  tokenHash: hashToken('secret'),
  status: 'pending',
  expiresAt: new Date(NOW.getTime() + 60_000),
  usedAt: null,
  createdAt: NOW,
  ...overrides,
});

test('a fresh token is redeemable', () => {
  assert.deepEqual(checkRedeemable(token(), NOW), { ok: true });
});

test('a spent token cannot be redeemed twice', () => {
  // The whole point of single use: a link in an inbox is a standing key.
  assert.deepEqual(checkRedeemable(token({ status: 'used' }), NOW), { ok: false, reason: 'used' });
});

test('an expired token is refused', () => {
  const expired = token({ expiresAt: new Date(NOW.getTime() - 1) });
  assert.deepEqual(checkRedeemable(expired, NOW), { ok: false, reason: 'expired' });
});

test('expiry is exclusive at the boundary', () => {
  // A token expiring exactly now is expired, not valid for one more millisecond.
  const boundary = token({ expiresAt: new Date(NOW.getTime()) });
  assert.equal(checkRedeemable(boundary, NOW).ok, false);
});

test('a token that is both spent and expired reports the more specific fact', () => {
  const both = token({ status: 'used', expiresAt: new Date(NOW.getTime() - 1) });
  assert.equal(checkRedeemable(both, NOW).reason, 'used');
});

test('a reset link lives minutes and a confirmation link lives hours', () => {
  // A reset link takes over an account; a confirmation link is harmless to
  // anyone but its owner.
  assert.ok(TOKEN_TTL_SECONDS['password-reset'] <= 60 * 60);
  assert.ok(TOKEN_TTL_SECONDS['email-verification'] >= 12 * 60 * 60);
  assert.ok(TOKEN_TTL_SECONDS['password-reset'] < TOKEN_TTL_SECONDS['email-verification']);
});

test('expiry is computed from the purpose', () => {
  assert.equal(
    expiryFor('password-reset', NOW).getTime() - NOW.getTime(),
    TOKEN_TTL_SECONDS['password-reset'] * 1000,
  );
});

test('the stored hash never equals the token', () => {
  const secret = 'a-real-token';
  const stored = hashToken(secret);
  // A dump of the table must not be usable to reset anyone's password.
  assert.notEqual(stored, secret);
  assert.ok(tokensMatch(secret, stored));
  assert.equal(tokensMatch('not-it', stored), false);
});

test('a revoked token points at the newer email rather than saying "invalid"', () => {
  // The commonest way to see this is pressing the older of two emails, and the
  // answer is in the reader's own inbox.
  assert.match(redemptionMessage('revoked'), /newer one was sent/);
  assert.match(redemptionMessage('expired'), /expired/);
  assert.match(redemptionMessage('used'), /already been used/);
});

test('links are absolute and route by purpose', () => {
  const verify = verificationUrl({
    baseUrl: 'https://accounts.example.test',
    purpose: 'email-verification',
    token: 'abc',
  });
  const reset = verificationUrl({
    baseUrl: 'https://accounts.example.test',
    purpose: 'password-reset',
    token: 'abc',
  });

  assert.equal(verify, 'https://accounts.example.test/verify-email?token=abc');
  assert.equal(reset, 'https://accounts.example.test/reset-password?token=abc');
});

test('a token with url-unsafe characters survives the link', () => {
  // Tokens are base64url so this should not arise, but a token that arrives
  // mangled is an unverifiable account and a support ticket.
  const url = verificationUrl({
    baseUrl: 'https://x.test',
    purpose: 'email-verification',
    token: 'a+b/c=',
  });
  assert.equal(new URL(url).searchParams.get('token'), 'a+b/c=');
});
