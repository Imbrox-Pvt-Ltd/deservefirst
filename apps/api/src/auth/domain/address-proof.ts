/**
 * Auth · domain/address-proof.ts
 * What an account set up before its address was confirmed is worth: nothing, by
 * itself.
 *
 * Sign-up is open, so anybody can type anybody's address and choose a password
 * for it. Until somebody has followed a link sent there, a password, a session,
 * a second factor or a token says nothing about whose mailbox it is.
 *
 * THE RULE. When a mailed link is the first proof of the address (an accepted
 * invitation, a password reset), the owner of the mailbox decides. Most of them
 * signed up themselves and overlooked a letter; a few find a stranger's work.
 * We cannot tell which, so they are shown what is there and asked:
 *
 *  - KEEP. The same account goes on with a new password. Every way in that was
 *    set before ends with it, and so that a second account of a stranger cannot
 *    act first, everybody and everything else with access to what it owns is
 *    PAUSED until the owner has looked at them (`AccessReviewService`).
 *  - FRESH. A new account takes the address, and the earlier one is closed with
 *    everything made in it. Nothing is cleared field by field, because a list
 *    of things to clear is a list somebody forgets to extend; a new id has none.
 *    What was made opens nothing through this address. An operator still sees it.
 *
 * An account that holds nothing has nothing to choose between: it starts afresh
 * without a question. Invitations other companies sent to the address go with
 * the address either way, and so does an operator's suspension: a link lifts none.
 *
 * The sign-up letter needs none of this: it confirms in the session that signed
 * up, or with its password. See `VerificationService.verifyEmail`.
 * Layer: domain.
 */

import { AuthRuleError } from './refusal';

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

/** Given only for an account that holds something, by whoever followed the link. */
export type AddressChoice = 'keep' | 'fresh';

/** Anything else on the wire is no choice, and no choice is asked for again. */
export const addressChoice = (value: unknown): AddressChoice | null =>
  value === 'keep' || value === 'fresh' ? value : null;

/** What an unconfirmed account holds, as the holder of the link may see it. */
export interface HeldThings {
  readonly stores: readonly {
    readonly name: string;
    readonly createdAt: string;
    /** People with access, this account not counted. */
    readonly otherPeople: number;
  }[];
  /** Companies without a store, and partner accounts, by name. */
  readonly companies: readonly string[];
}

export const holdsSomething = (held: HeldThings): boolean =>
  held.stores.length > 0 || held.companies.length > 0;

/** What a followed link does to the account, or a refusal that says what to do first. */
export function settlementOf(
  account: AccountStanding,
  choice: AddressChoice | null,
  holds: boolean,
): 'confirmed' | AddressChoice {
  if (!startsAfresh(account)) {
    // Answered in another tab, or by another letter. The other answer stands.
    if (choice) {
      throw new AuthRuleError(
        'choice',
        'This question was already answered. Open the link again.',
        'auth.choice.answered',
      );
    }
    return 'confirmed';
  }
  if (choice) return choice;
  if (!holds) return 'fresh';
  throw new AuthRuleError(
    'choice',
    'Choose first: keep what is in this account, or start fresh.',
    'auth.choice.needed',
  );
}
