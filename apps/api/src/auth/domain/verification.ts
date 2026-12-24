/**
 * Auth · domain/verification.ts
 * Email confirmation and password reset — the same shape, twice.
 *
 * One model for both because they are the same object: a secret sent to an
 * address, good once, for a while. Two implementations would drift, and the
 * half that drifted would be the one nobody exercises weekly.
 *
 * THE TOKEN IS NEVER STORED. Only its hash is, so a dump of this table cannot
 * be used to reset anybody's password — which is the entire point of the table
 * existing at all. The plaintext exists exactly once, in the email.
 *
 * Reset lives for MINUTES and verification for HOURS. A reset link is a
 * standing invitation to take over an account and belongs in the smallest
 * window somebody can actually act in; a confirmation link is harmless to
 * anyone but its owner and gets to survive a night's sleep.
 * Layer: domain.
 */

import type { UserId } from '@deservefirst/contracts';

/**
 * `invitation` joins the other two rather than getting a parallel mechanism.
 *
 * An invitation link is the same object as a verification link — a secret sent
 * to an address, redeemable once, that expires. Building a second table and a
 * second redeem path would mean two places to get token hashing, expiry and
 * single-use wrong.
 */
export type TokenPurpose = 'email-verification' | 'password-reset' | 'invitation';

export type TokenStatus = 'pending' | 'used' | 'revoked';

export interface VerificationToken {
  readonly id: string;
  readonly userId: UserId;
  readonly purpose: TokenPurpose;
  /** sha256 of the token. The token itself is never persisted. */
  readonly tokenHash: string;
  readonly status: TokenStatus;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly createdAt: Date;
}

export const TOKEN_TTL_SECONDS: Readonly<Record<TokenPurpose, number>> = {
  'email-verification': 24 * 60 * 60,
  'password-reset': 30 * 60,
  /**
   * A week. Longer than the others on purpose: a colleague invited on a Friday
   * should not find a dead link on Monday, and an invitation is useless to a
   * thief without also controlling the mailbox it was sent to.
   */
  invitation: 7 * 24 * 60 * 60,
};

export class VerificationError extends Error {
  readonly status: number = 400;
  constructor(
    detail: string,
    readonly reason?: string,
  ) {
    super(detail);
    this.name = 'VerificationError';
  }
}

/**
 * Whether a token may be redeemed right now.
 *
 * Returns a REASON rather than a boolean because the caller has to decide what
 * to tell somebody, and "expired" deserves an offer to send another where
 * "already used" does not.
 */
export type RedemptionCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'expired' | 'used' | 'revoked' };

export function checkRedeemable(token: VerificationToken, now: Date): RedemptionCheck {
  if (token.status === 'used') return { ok: false, reason: 'used' };
  if (token.status === 'revoked') return { ok: false, reason: 'revoked' };
  // Checked after status, so a token that is both expired and spent reports the
  // more specific fact.
  if (token.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: 'expired' };
  return { ok: true };
}

/** What a person is told. Deliberately not the internal reason verbatim. */
export function redemptionMessage(reason: 'expired' | 'used' | 'revoked'): string {
  switch (reason) {
    case 'expired':
      return 'That link has expired. Ask for a new one.';
    case 'used':
      return 'That link has already been used. Ask for a new one if you still need it.';
    case 'revoked':
      /**
       * Says a newer link exists, because the commonest way to see this is
       * pressing the older of two emails — and "invalid" would send somebody
       * to support when the answer is in their own inbox.
       */
      return 'That link is no longer valid — a newer one was sent. Use the most recent email.';
  }
}

export function expiryFor(purpose: TokenPurpose, now: Date): Date {
  return new Date(now.getTime() + TOKEN_TTL_SECONDS[purpose] * 1000);
}

/**
 * The link that goes in the email.
 *
 * Absolute, because a relative URL in an email resolves against the mail client
 * and goes nowhere. The token travels in the query string, which is where the
 * recipient's browser can hand it back — with the consequence that it will be
 * in their history, which is why these expire quickly and burn on use.
 */
export function verificationUrl(input: {
  baseUrl: string;
  purpose: TokenPurpose;
  token: string;
}): string {
  const path =
    input.purpose === 'password-reset'
      ? '/reset-password'
      : input.purpose === 'invitation'
        ? '/invitation'
        : '/verify-email';
  const url = new URL(path, input.baseUrl);
  url.searchParams.set('token', input.token);
  return url.toString();
}
