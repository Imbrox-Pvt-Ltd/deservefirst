/**
 * Auth · tests/verification-service.test.mjs
 * The promises the reset and verification flows make.
 *
 * These are the ones that are invisible in a browser and expensive to get
 * wrong: that requesting a reset for an unknown address is indistinguishable
 * from a real one, that a link burns on use, and that a reset ends every other
 * session.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { VerificationService } from '../../../dist/auth/application/index.js';
import { Mailer, MemoryTransport } from '../../../dist/core/mail/index.js';
import { hashToken } from '../../../dist/auth/domain/index.js';

const NOW = new Date('2026-08-07T12:00:00Z');

function harness({ users = [{ id: 'u1', email: 'ada@example.test' }] } = {}) {
  const state = { tokens: [], passwords: {}, verified: {}, revoked: [], audits: [], ids: 0 };

  const repo = {
    async create(token) { state.tokens.push({ ...token }); },
    async findByHash(hash) { return state.tokens.find((t) => t.tokenHash === hash) ?? null; },
    async markUsed(id, at) {
      const t = state.tokens.find((x) => x.id === id);
      if (t) { t.status = 'used'; t.usedAt = at; }
    },
    async confirmAddress({ id, userId, at }) {
      const t = state.tokens.find((x) => x.id === id);
      if (t?.status !== 'pending') return false;
      t.status = 'used';
      state.verified[userId] = at;
      return true;
    },
    async revokeOutstanding(userId, purpose) {
      for (const t of state.tokens) {
        if (t.userId === userId && t.purpose === purpose && t.status === 'pending') t.status = 'revoked';
      }
    },
  };

  const identity = {
    async findUserByEmail(email) { return users.find((u) => u.email === email) ?? null; },
    async findUserById(id) { return users.find((u) => u.id === id) ?? null; },
    async updatePasswordHash(userId, hash) { state.passwords[userId] = hash; },
  };

  const mailer = new Mailer(new MemoryTransport(), {
    newId: () => `mail-${(state.ids += 1)}`,
    now: () => NOW,
    warn: () => {},
    info: () => {},
  });

  const service = new VerificationService(repo, identity, mailer, {
    newId: () => `tok-${(state.ids += 1)}`,
    now: () => NOW,
    baseUrl: () => 'https://accounts.example.test',
    brandName: () => 'DeserveFirst',
    revokeAllSessions: async (userId) => { state.revoked.push(userId); return 3; },
    audit: async (event) => { state.audits.push(event); },
  });

  /** Pulls the token out of the email, the way a person would. */
  const linkToken = () => {
    const [delivery] = mailer.recent();
    const match = /token=([^\s&"]+)/.exec(delivery.text);
    return match?.[1] ?? null;
  };

  return { service, state, mailer, linkToken };
}

test('requesting a reset for an unknown address is indistinguishable from a real one', async () => {
  const known = harness();
  const unknown = harness();

  await known.service.requestPasswordReset('ada@example.test');
  await unknown.service.requestPasswordReset('nobody@example.test');

  // Both resolve, neither throws, neither returns anything to branch on. This
  // page is reachable without even a flow id, so a "no such account" here is a
  // worse oracle than the one on the lookup step.
  assert.equal(known.state.tokens.length, 1);
  assert.equal(unknown.state.tokens.length, 0);
  assert.equal(unknown.mailer.recent().length, 0);
});

test('a mail that cannot be sent does not give a real address away', async () => {
  const h = harness();
  h.mailer.send = async () => { throw new Error('mail is down'); };
  await h.service.requestPasswordReset('ada@example.test');
  assert.deepEqual(h.state.audits.map((event) => event.action), ['auth.password_reset.send_failed']);
});

test('an unknown address is still audited, without a user id', async () => {
  const h = harness();
  await h.service.requestPasswordReset('nobody@example.test');

  const [event] = h.state.audits;
  assert.equal(event.action, 'auth.password_reset.requested_unknown');
  assert.equal(event.userId, null);
});

test('asking twice leaves exactly one live link', async () => {
  const h = harness();
  await h.service.requestPasswordReset('ada@example.test');
  const first = h.linkToken();
  await h.service.requestPasswordReset('ada@example.test');

  // Otherwise a mailbox accumulates working keys.
  const live = h.state.tokens.filter((t) => t.status === 'pending');
  assert.equal(live.length, 1);
  await assert.rejects(
    () => h.service.resetPassword({ token: first, password: 'a-perfectly-fine-passphrase' }),
    /no longer valid/,
  );
});

test('a reset link burns on use', async () => {
  const h = harness();
  await h.service.requestPasswordReset('ada@example.test');
  const token = h.linkToken();

  await h.service.resetPassword({ token, password: 'a-perfectly-fine-passphrase' });
  await assert.rejects(
    () => h.service.resetPassword({ token, password: 'another-fine-passphrase' }),
    /already been used/,
  );
});

test('a reset ends every other session', async () => {
  const h = harness();
  await h.service.requestPasswordReset('ada@example.test');
  await h.service.resetPassword({ token: h.linkToken(), password: 'a-perfectly-fine-passphrase' });

  // A person resetting is locked out or compromised; leaving the attacker's
  // session alive makes the reset theatre.
  assert.deepEqual(h.state.revoked, ['u1']);
  const completed = h.state.audits.find((e) => e.action === 'auth.password_reset.completed');
  assert.equal(completed.metadata.sessionsRevoked, 3);
});

test('a verification token cannot be redeemed at the reset endpoint', async () => {
  const h = harness();
  await h.service.sendVerification('u1');
  const token = h.linkToken();

  // And the message must not confirm the token exists — that would reveal a
  // live verification for somebody.
  await assert.rejects(
    () => h.service.resetPassword({ token, password: 'a-perfectly-fine-passphrase' }),
    /not valid/,
  );
});

test('verifying marks the address confirmed and burns the token', async () => {
  const h = harness();
  await h.service.sendVerification('u1');
  const token = h.linkToken();

  const result = await h.service.verifyEmail(token);

  assert.equal(result.userId, 'u1');
  assert.equal(h.state.verified.u1?.getTime(), NOW.getTime());
  await assert.rejects(() => h.service.verifyEmail(token), /already been used/);
});

test('of several who follow one confirmation link at once, one confirms', async () => {
  const h = harness();
  await h.service.sendVerification('u1');
  const token = h.linkToken();
  const answers = await Promise.allSettled([1, 2, 3].map(() => h.service.verifyEmail(token)));
  assert.deepEqual(answers.map((a) => a.status).sort(), ['fulfilled', 'rejected', 'rejected']);
});

test('a reset refuses a password the policy rejects', async () => {
  const h = harness();
  await h.service.requestPasswordReset('ada@example.test');

  await assert.rejects(
    () => h.service.resetPassword({ token: h.linkToken(), password: 'short' }),
    /password/i,
  );
});

test('the token is never stored in plaintext', async () => {
  const h = harness();
  await h.service.requestPasswordReset('ada@example.test');
  const token = h.linkToken();

  // A dump of this table must not reset anybody's password.
  for (const stored of h.state.tokens) {
    assert.notEqual(stored.tokenHash, token);
    assert.equal(stored.tokenHash, hashToken(token));
  }
});

test('the email carries the link in both parts', async () => {
  const h = harness();
  await h.service.requestPasswordReset('ada@example.test');
  const [delivery] = h.mailer.recent();

  assert.ok(delivery.text.includes('https://accounts.example.test/reset-password'));
  assert.ok(delivery.html.includes('https://accounts.example.test/reset-password'));
  assert.equal(delivery.metadata.kind, 'password-reset');
});
