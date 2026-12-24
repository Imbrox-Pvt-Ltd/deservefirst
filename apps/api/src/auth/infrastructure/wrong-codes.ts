/**
 * Auth · infrastructure/wrong-codes.ts
 * The two columns of `users` that count wrong authenticator codes, read and
 * written in one place. The rule is in `domain/code-guesses.ts`.
 * Layer: infrastructure.
 */

import { NO_WRONG_CODES, type WrongCodes } from '../domain';

export const wrongCodesOf = (row: Record<string, unknown>): WrongCodes => ({
  count: Number(row.mfa_wrong_codes ?? 0),
  lastAt: row.mfa_wrong_at ? new Date(row.mfa_wrong_at as Date | string) : null,
});

export const wrongCodesColumns = (wrong: WrongCodes) => ({
  mfa_wrong_codes: wrong.count,
  mfa_wrong_at: wrong.lastAt,
});

/** For an account whose two-step begins or ends. */
export const NO_WRONG_CODES_YET = wrongCodesColumns(NO_WRONG_CODES);
