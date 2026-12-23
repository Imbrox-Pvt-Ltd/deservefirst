/**
 * Auth · domain/signup-policy.ts
 * Who may create an account on this platform.
 *
 * Open until an operator says otherwise. An invitation and `operator:create`
 * are not sign-ups and never ask.
 * Layer: domain (pure).
 */

export const SIGNUP_POLICIES = ['anyone', 'invited'] as const;
export type SignupPolicy = (typeof SIGNUP_POLICIES)[number];

/** Nothing stored is the default. Something unreadable is read as the stricter answer. */
export function signupPolicyFrom(stored: unknown): SignupPolicy {
  if (stored === null || stored === undefined) return 'anyone';
  return stored === 'anyone' ? 'anyone' : 'invited';
}

/** Where the choice is kept, with who made it. */
export interface SignupPolicyRecord {
  read(): Promise<SignupPolicy>;
  /** False when it was already so. */
  write(change: { policy: SignupPolicy; actorId: string; at: Date }): Promise<boolean>;
}

/** The same words for every address, so it says nothing about the one that was typed. */
export class SignupClosedError extends Error {
  readonly status = 403;
  readonly code = 'forbidden';
  readonly reason = 'auth.error.invitedOnly';

  constructor() {
    super('New accounts are by invitation only.');
    this.name = 'SignupClosedError';
  }
}
