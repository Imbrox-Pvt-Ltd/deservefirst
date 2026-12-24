/**
 * Platform CLI · confirm-address.mjs
 * What a command says when an account's address was never confirmed.
 *
 * One text for every command that refuses such an account. A password reset
 * confirms an address too, and asks a question whose wrong answer leaves
 * everything in the account behind, so it comes second and with its answer.
 * Words in quotation marks are the screens' own; `upgrade-guide.test.mjs`
 * holds them to that.
 * Layer: tooling.
 */

const steps = (who, where, fresh) =>
  `${who} signs in themselves, opens ${where} and presses “Resend confirmation” under “Confirm your email”; ` +
  'nobody is interrupted. Only if they forgot the password do they ask for a reset, themselves, and answer ' +
  `“This is mine, keep it”: the other answer gives them an empty account${fresh}`;

/** For the owner of a store that exists. */
export const OWNER_CONFIRMS = steps('The owner', 'the store', ' without the store');

/** For anybody. Sign-up is open, so a stranger may have made the account. */
export const PERSON_CONFIRMS =
  `${steps('That person', 'their account page', '')}. ` +
  'If they never made this account, somebody else did: then “I did not make this, start fresh” is the right answer';
