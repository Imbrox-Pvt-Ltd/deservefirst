/**
 * Auth · infrastructure/second-factor.ts
 * What a code comes to, and what is written on the person's row for it. Asked
 * at sign-in and again before two-step sign-in is changed, by the same count of
 * wrong ones. The row is held by the caller, so one code is weighed at a time.
 * Scope: platform. A person, whichever store they are in.
 * Layer: infrastructure.
 */

import type { Query, Valued } from '../../core/query';
import type { SecondFactorCode, SecondFactorOutcome } from '../application';
import { afterRightCode, afterWrongCode, codesPausedUntil, redeemRecoveryCode, totpStepOf } from '../domain';
import { parseJsonArray } from './json-array';
import { wrongCodesColumns, wrongCodesOf } from './wrong-codes';

export interface TwoStepRow extends Record<string, unknown> {
  status: string;
  mfa_secret: string | null;
  mfa_last_step: number | string | null;
  recovery_code_hashes: unknown;
}

type Weighed = SecondFactorOutcome & { readonly write?: Readonly<Record<string, Valued>> };

export const weigh = (row: TwoStepRow, given: SecondFactorCode, at: Date): Weighed =>
  given.kind === 'recovery' ? recoveryCode(row, given.code) : authenticatorCode(row, given.code, at);

/** Weighs a code for somebody signed in already, and spends it. `moved`: two-step is off. */
export async function spendCode(
  tx: Query,
  userId: string,
  given: SecondFactorCode,
  at: Date,
): Promise<SecondFactorOutcome> {
  const person = () => tx.table<TwoStepRow>('users', { scope: 'none' }).where('id', userId).where('mfa_enabled', 1);
  const row = await person().forUpdate().first();
  if (!row) return { outcome: 'moved' };
  const { write, ...outcome } = weigh(row, given, at);
  if (write) await person().update(write);
  return outcome;
}

function authenticatorCode(row: TwoStepRow, code: string, at: Date): Weighed {
  const before = wrongCodesOf(row);
  // Before the code is looked at, so a right one and a wrong one are answered alike.
  const until = codesPausedUntil(before, at);
  if (until) return { outcome: 'paused', until };

  const step = row.mfa_secret ? totpStepOf(row.mfa_secret, code, at.getTime()) : null;
  const used = step !== null && row.mfa_last_step !== null && step <= Number(row.mfa_last_step);
  if (step === null || used) {
    const wrong = afterWrongCode(before, at);
    return { outcome: used ? 'used' : 'wrong', wrongCodes: wrong.count, write: wrongCodesColumns(wrong) };
  }
  return {
    outcome: 'passed',
    recoveryCodesLeft: null,
    write: { mfa_last_step: step, ...wrongCodesColumns(afterRightCode(before, at)) },
  };
}

function recoveryCode(row: TwoStepRow, code: string): Weighed {
  const { redeemed, remaining } = redeemRecoveryCode(code, parseJsonArray(row.recovery_code_hashes));
  if (!redeemed) return { outcome: 'wrong', wrongCodes: null };
  return {
    outcome: 'passed',
    recoveryCodesLeft: remaining.length,
    write: { recovery_code_hashes: JSON.stringify(remaining) },
  };
}
