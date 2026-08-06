/**
 * Payments · domain/offline.ts
 * Cash on delivery, bank transfer, cheque — the methods where nobody is called.
 *
 * The platform fulfils these itself. There is no provider to reach, no callback
 * to verify and no third party who knows anything we do not, which makes them
 * the one payment method that can be built and proven without an account
 * anywhere.
 *
 * They are still providers, and still sessions. Modelling them as a special
 * case beside the extension model would mean two ways a payment can happen, two
 * places to read to answer "was this paid?", and a checkout that branches on
 * which kind it is. They differ in exactly one respect — who advances the
 * session — and that is a difference the state machine already expresses.
 *
 * **The rule that matters more than any other here: an offline payment is never
 * `resolved` at checkout.** Nothing has been paid. Cash on delivery is money
 * that will arrive when the parcel does, and a bank transfer is money somebody
 * has promised to send. Marking either as settled would tell a merchant they
 * have been paid when they have not — and every downstream decision, from
 * fulfilment to accounting, is made on that flag.
 *
 * `pending` is the honest state, and it is what the state machine already means
 * by it: accepted, not settled. A human resolves it later, from the admin,
 * having actually seen the money.
 * Layer: domain (pure).
 */

import { assertProviderValid, type ProviderRegistration } from './provider';
import type { SessionStatus } from './session';

/**
 * A payment method a merchant collects themselves.
 *
 * `instructions` is the whole product. A customer choosing "bank transfer" and
 * being shown nothing has no way to pay, so this is what turns a row in a
 * database into a method somebody can actually use.
 */
export interface OfflineMethod {
  readonly id: string;
  /** What a customer sees at checkout — "Cash on delivery". */
  readonly name: string;
  /**
   * What a customer must do, shown after they place the order and again on the
   * confirmation. Rendered as text, never as markup: a merchant pasting from a
   * word processor should not be able to put a script tag on their own
   * confirmation page.
   */
  readonly instructions: string;
  /**
   * Whether the merchant wants to approve each one before fulfilling.
   *
   * Cash on delivery usually does not — the courier collects. A bank transfer
   * usually does, because nothing has arrived until it has.
   */
  readonly requiresApproval: boolean;
  readonly active: boolean;
}

/** How much a merchant may write in instructions before it stops being read. */
const MAX_INSTRUCTIONS = 2000;

export class OfflineMethodInvalidError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(`${field} ${detail}`);
    this.name = 'OfflineMethodInvalidError';
  }
}

export function assertOfflineMethodValid(method: OfflineMethod): void {
  if (method.name.trim() === '') {
    throw new OfflineMethodInvalidError('name', 'is required — a customer chooses it by name.');
  }

  /**
   * Instructions are required, and that is not pedantry.
   *
   * A customer who picks "bank transfer" and is shown nothing has no way to
   * pay. The order exists, the merchant is waiting for money that will never
   * arrive, and neither of them knows why.
   */
  if (method.instructions.trim() === '') {
    throw new OfflineMethodInvalidError(
      'instructions',
      'are required — without them a customer has no way to pay.',
    );
  }

  if (method.instructions.length > MAX_INSTRUCTIONS) {
    throw new OfflineMethodInvalidError(
      'instructions',
      `must be under ${MAX_INSTRUCTIONS} characters.`,
    );
  }
}

/**
 * The offline method as a provider, so the rest of the platform sees one model.
 *
 * `appId` is the platform itself. A first-party method is not installed by
 * anybody, and inventing a fake app id would put a row in the apps list that a
 * merchant could uninstall and thereby lose cash on delivery.
 */
export const PLATFORM_APP_ID = 'platform';

export function asProvider(method: OfflineMethod): ProviderRegistration {
  const provider: ProviderRegistration = {
    id: method.id,
    appId: PLATFORM_APP_ID,
    name: method.name,
    methodKinds: ['offline'],
    // Offline methods restrict nothing: a merchant taking cash takes whatever
    // their store is priced in, wherever they deliver.
    currencies: [],
    countries: [],
    sessionUrl: null,
    /**
     * Never test mode.
     *
     * There is nothing to sandbox — no third party, no keys, no fake responses.
     * A "test" cash-on-delivery method would be a real one that lied about
     * being real.
     */
    testMode: false,
    active: method.active,
  };

  assertProviderValid(provider);
  return provider;
}

/**
 * The state an offline session opens into, and it is never `resolved`.
 *
 * See the file note: nothing has been paid yet. This function exists mostly so
 * that the rule has one home and one test, rather than being a literal repeated
 * wherever a session is opened — the day somebody "optimises" cash on delivery
 * by resolving it immediately, they have to come here and delete a comment
 * explaining why not.
 */
export function openingStatusFor(_method: OfflineMethod): SessionStatus {
  return 'pending';
}

/**
 * What the customer is told once the order is placed.
 *
 * The amount is included because instructions almost always need it — "transfer
 * £42.00 to…" — and a merchant should not have to keep a number in their
 * instructions text that goes stale the moment prices change.
 */
export function instructionsFor(
  method: OfflineMethod,
  amount: { formatted: string },
): string {
  return method.instructions.replace(/\{\{\s*amount\s*\}\}/g, amount.formatted);
}
