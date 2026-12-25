/**
 * Auth · application/second-factor.ts
 * A code somebody gave, what came of it, and the words for one that was not
 * accepted. The same at sign-in and on the account page.
 * Layer: application.
 */

export interface SecondFactorCode {
  readonly kind: 'authenticator' | 'recovery';
  readonly code: string;
}

export type SecondFactorOutcome =
  | { readonly outcome: 'passed'; readonly recoveryCodesLeft: number | null }
  /** `used`: right, and used already. The count is the account's; a recovery code has none. */
  | { readonly outcome: 'wrong' | 'used'; readonly wrongCodes: number | null }
  /** Not looked at: too many wrong ones before it. */
  | { readonly outcome: 'paused'; readonly until: Date }
  /** Nothing waited for it, or not any more. */
  | { readonly outcome: 'moved' };

export interface CodeRefusal {
  readonly detail: string;
  /** Catalogue key. */
  readonly reason: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export function codeRefusal(
  result: Exclude<SecondFactorOutcome, { readonly outcome: 'passed' | 'moved' }>,
  at: Date,
): CodeRefusal {
  if (result.outcome === 'paused') {
    const minutes = Math.max(1, Math.ceil((result.until.getTime() - at.getTime()) / 60_000));
    return {
      detail:
        `Too many wrong codes for this account. No code is checked for another ${minutes} min. ` +
        'A recovery code works now, and so does a new code after a password reset.',
      reason: 'auth.error.codesPaused',
      params: { minutes },
    };
  }
  // A correct code that was used already: whoever has just turned two-step on
  // meets this, and "not valid" would tell them their app is wrong.
  if (result.outcome === 'used') {
    return { detail: 'That code has been used. Wait for the next one in your app.', reason: 'auth.error.codeUsed' };
  }
  return { detail: 'That verification code is not valid.', reason: 'state.code.rejected' };
}
