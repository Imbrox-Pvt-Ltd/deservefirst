/**
 * Auth · domain/address-proof.ts
 * What an account set up before its address was confirmed is worth: nothing.
 *
 * Sign-up is open, so anybody can type anybody's address and choose a password
 * for it. Until somebody has followed a link sent there, a password, a session,
 * a second factor or a token says nothing about whose mailbox it is.
 *
 * THE RULE. When a mailed link is the first proof of the address (an accepted
 * invitation, a password reset), the owner of the mailbox STARTS AFRESH: a new
 * account takes the address, and the earlier one is closed with everything that
 * was made in it. Nothing is cleared field by field, because a list of things
 * to clear is a list somebody forgets to extend; a new id has none of them.
 *
 *  - The company, stores, roles, partner links and names made before stay with
 *    the closed account. They open nothing for anybody through this address,
 *    and do not become the new person's. An operator can still see them.
 *  - Invitations other companies sent to the address go with the address, for
 *    that is what they were sent to.
 *  - An operator's suspension goes with the address too: a link lifts none.
 *
 * Somebody who signed up themselves and never confirmed loses nothing unless
 * they choose this: the sign-up letter confirms in the session that signed up,
 * or with its password, and keeps it all. See `VerificationService.verifyEmail`.
 * Layer: domain.
 */

export interface AccountStanding {
  readonly status: string;
  readonly emailConfirmed: boolean;
  readonly hasPassword: boolean;
}

/** Somebody set this account up, and nothing shows it was the mailbox's owner. */
export const startsAfresh = (account: AccountStanding): boolean =>
  !account.emailConfirmed &&
  // An invited account has an address and nothing else: nobody was there yet.
  (account.hasPassword || account.status !== 'invited');

/** Whether the person following a link has to choose a password. */
export const needsNewPassword = (account: AccountStanding): boolean =>
  !account.hasPassword || startsAfresh(account);
