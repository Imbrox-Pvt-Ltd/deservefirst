/**
 * Auth · tests/mfa-service.test.mjs
 * The rules that stop two-factor locking somebody out of their own account.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { MfaError, MfaService } from '../../../dist/auth/application/index.js';
import { generateTotp } from '../../../dist/auth/domain/index.js';
import { hashPassword } from '../../../dist/auth/domain/index.js';

const NOW = new Date('2026-08-08T02:00:00Z');

async function harness({ mfaEnabled = false } = {}) {
  const passwordHash = await hashPassword('a-perfectly-fine-passphrase');
  const state = { user: { id: 'u1', email: 'ada@example.test', mfaEnabled }, secret: null, enabled: mfaEnabled, codes: [], audits: [] };

  const identity = {
    async findUserById() { return { ...state.user, mfaEnabled: state.enabled }; },
    async passwordHashFor() { return passwordHash; },
    async enableMfa(_id, input) {
      if (state.enabled) return false;
      Object.assign(state, {
        enabled: true, secret: input.secret, codes: [...input.recoveryCodeHashes], usedStep: input.usedStep,
      });
      return true;
    },
    async disableMfa() {
      if (!state.enabled) return false;
      Object.assign(state, { enabled: false, secret: null, codes: [], usedStep: null });
      return true;
    },
    async replaceRecoveryCodes(_id, hashes) {
      if (state.enabled) state.codes = [...hashes];
      return state.enabled;
    },
  };

  const service = new MfaService(identity, {
    now: () => NOW,
    issuer: () => 'DeserveFirst',
    audit: async (e) => { state.audits.push(e); },
  });

  return { service, state };
}

test('beginning enrolment does NOT enable anything', async () => {
  const h = await harness();
  const { secret, otpauthUrl } = await h.service.beginEnrolment('u1');

  // The failure being prevented: enabling against an app that never stored the
  // secret, which locks somebody out with no way back.
  assert.equal(h.state.enabled, false);
  assert.equal(h.state.secret, null);
  assert.ok(otpauthUrl.startsWith('otpauth://totp/'));
  assert.ok(otpauthUrl.includes(encodeURIComponent('ada@example.test')));
  assert.ok(secret.length > 0);
});

test('a correct code enables it and returns recovery codes once', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');

  const result = await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));

  assert.equal(h.state.enabled, true);
  assert.equal(h.state.secret, secret);
  assert.ok(result.recoveryCodes.length > 0);
  // Stored hashed, never in plaintext.
  assert.equal(h.state.codes.length, result.recoveryCodes.length);
  for (const code of result.recoveryCodes) assert.ok(!h.state.codes.includes(code));
});

test('a wrong code does not enable it, and the same secret still works', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');

  await assert.rejects(() => h.service.confirmEnrolment('u1', '000000'), MfaError);
  assert.equal(h.state.enabled, false);

  /**
   * The pending secret survives a wrong code. Discarding it would make a typo
   * cost a rescan of the QR, which is the commonest way somebody abandons
   * setting this up.
   */
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
  assert.equal(h.state.enabled, true);
  assert.equal(h.state.secret, secret);
});

test('disabling requires the password, not a code', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));

  await assert.rejects(() => h.service.disable('u1', 'wrong-password'), MfaError);
  assert.equal(h.state.enabled, true);

  // The threat is somebody at an unlocked laptop, who has the session and often
  // the phone. The password is what they do not have.
  await h.service.disable('u1', 'a-perfectly-fine-passphrase');
  assert.equal(h.state.enabled, false);
  assert.equal(h.state.secret, null);
});

test('disabling clears the recovery codes', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
  await h.service.disable('u1', 'a-perfectly-fine-passphrase');

  // Codes for a factor that is off are a standing bypass.
  assert.deepEqual(h.state.codes, []);
});

test('regenerating replaces the old set and needs the password', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  const first = await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));

  await assert.rejects(() => h.service.regenerateRecoveryCodes('u1', 'nope'), MfaError);

  const second = await h.service.regenerateRecoveryCodes('u1', 'a-perfectly-fine-passphrase');
  assert.notDeepEqual([...first.recoveryCodes], [...second.recoveryCodes]);
  assert.equal(h.state.codes.length, second.recoveryCodes.length);
});

test('enabling twice is refused', async () => {
  const h = await harness({ mfaEnabled: true });
  await assert.rejects(() => h.service.beginEnrolment('u1'), MfaError);
});

test('the code that turned it on is used, and off forgets it', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
  assert.equal(h.state.usedStep, Math.floor(NOW.getTime() / 30_000));

  await h.service.disable('u1', 'a-perfectly-fine-passphrase');
  assert.equal(h.state.usedStep, null);
});

test('new recovery codes are refused where two-step is off', async () => {
  const h = await harness();
  await assert.rejects(
    () => h.service.regenerateRecoveryCodes('u1', 'a-perfectly-fine-passphrase'),
    (error) => error.reason === 'security.error.notOn',
  );
  assert.deepEqual(h.state.codes, []);
});

test('turning it on is audited as a security event', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
  await h.service.disable('u1', 'a-perfectly-fine-passphrase');

  const on = h.state.audits.find((e) => e.action === 'auth.mfa.enabled');
  const off = h.state.audits.find((e) => e.action === 'auth.mfa.disabled');
  assert.equal(on.severity, 'warning');
  // Turning it OFF is the more serious of the two.
  assert.equal(off.severity, 'critical');
});
