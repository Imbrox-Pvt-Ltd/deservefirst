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
  const state = { user: { id: 'u1', email: 'ada@example.test', mfaEnabled }, secret: null, enabled: mfaEnabled, codes: [], audits: [], warned: [], outcome: null, weighed: 0 };
  // The weighing itself is the database's, in used-once and code-guesses. "right" is right here.
  state.weigh = ({ code }) => {
    state.weighed += 1;
    if (!state.enabled) return { outcome: 'moved' };
    return code === 'right' ? { outcome: 'passed', recoveryCodesLeft: null } : state.outcome;
  };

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
    async disableMfa(_id, given) {
      const weighed = state.weigh(given);
      if (weighed.outcome === 'passed') Object.assign(state, { enabled: false, secret: null, codes: [], usedStep: null });
      return weighed;
    },
    async replaceRecoveryCodes(_id, hashes, given) {
      const weighed = state.weigh(given);
      if (weighed.outcome === 'passed') state.codes = [...hashes];
      return weighed;
    },
  };

  const service = new MfaService(identity, {
    now: () => NOW,
    issuer: () => 'DeserveFirst',
    warnOfGuesses: async (id) => { state.warned.push(id); },
    audit: async (e) => { state.audits.push(e); },
  });

  return { service, state };
}

const PASS = 'a-perfectly-fine-passphrase';
const both = (code = 'right', password = PASS, kind = 'authenticator') => ({ password, given: { kind, code } });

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

test('disabling requires the password and a code', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));

  await assert.rejects(() => h.service.disable('u1', both('right', 'wrong-password')), MfaError);
  assert.equal(h.state.enabled, true);

  await h.service.disable('u1', both());
  assert.equal(h.state.enabled, false);
  assert.equal(h.state.secret, null);
});

test('disabling clears the recovery codes', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
  await h.service.disable('u1', both());

  // Codes for a factor that is off are a standing bypass.
  assert.deepEqual(h.state.codes, []);
});

test('regenerating replaces the old set and needs the password', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  const first = await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));

  await assert.rejects(() => h.service.regenerateRecoveryCodes('u1', both('right', 'nope')), MfaError);

  const second = await h.service.regenerateRecoveryCodes('u1', both());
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

  await h.service.disable('u1', both());
  assert.equal(h.state.usedStep, null);
});

test('new recovery codes are refused where two-step is off', async () => {
  const h = await harness();
  await assert.rejects(
    () => h.service.regenerateRecoveryCodes('u1', both()),
    (error) => error.reason === 'security.error.notOn',
  );
  assert.deepEqual(h.state.codes, []);
});

test('turning it on is audited as a security event', async () => {
  const h = await harness();
  const { secret } = await h.service.beginEnrolment('u1');
  await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
  await h.service.disable('u1', both());

  const on = h.state.audits.find((e) => e.action === 'auth.mfa.enabled');
  const off = h.state.audits.find((e) => e.action === 'auth.mfa.disabled');
  assert.equal(on.severity, 'warning');
  // Turning it OFF is the more serious of the two.
  assert.equal(off.severity, 'critical');
});

for (const [name, change] of [
  ['turning it off', (h, by) => h.service.disable('u1', by)],
  ['new recovery codes', (h, by) => h.service.regenerateRecoveryCodes('u1', by)],
]) {
  test(`${name}: the password without a right code changes nothing`, async () => {
    const h = await harness();
    const { secret } = await h.service.beginEnrolment('u1');
    await h.service.confirmEnrolment('u1', generateTotp(secret, NOW.getTime()));
    const before = [...h.state.codes];
    const refused = (outcome, reason) => {
      h.state.outcome = outcome;
      return assert.rejects(() => change(h, both('wrong')), (error) => error.status === 400 && error.reason === reason);
    };
    await refused({ outcome: 'wrong', wrongCodes: 1 }, 'state.code.rejected');
    await refused({ outcome: 'used', wrongCodes: 2 }, 'auth.error.codeUsed');
    assert.deepEqual(h.state.warned, []);
    await refused({ outcome: 'wrong', wrongCodes: 5 }, 'state.code.rejected');
    assert.deepEqual(h.state.warned, ['u1'], 'as at sign-in, the owner hears of the first pause');
    await refused({ outcome: 'paused', until: new Date(NOW.getTime() + 90_000) }, 'auth.error.codesPaused');
    await refused({ outcome: 'wrong', wrongCodes: null }, 'state.code.rejected');
    assert.equal(h.state.enabled, true);
    assert.deepEqual(h.state.codes, before);

    // No code is even looked at for whoever does not know the password.
    h.state.weighed = 0;
    await assert.rejects(() => change(h, both('right', 'nope')), (error) => error.reason === 'security.error.password');
    assert.equal(h.state.weighed, 0);
  });
}
