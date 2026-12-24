/**
 * Auth · domain/mail-limit.ts
 * What somebody is told when an address was written to too often.
 * Layer: domain (pure).
 */

import { AuthRuleError } from './refusal';

/** Refuses when there is time to wait. */
export function refuseWait(seconds: number): void {
  if (seconds <= 0) return;
  const minutes = Math.ceil(seconds / 60);
  throw new AuthRuleError(
    'email',
    `Several emails were already sent to this address. Look in its inbox and spam folder, or try again in ${minutes} min.`,
    'mail.error.tooMany',
    { minutes },
  );
}
