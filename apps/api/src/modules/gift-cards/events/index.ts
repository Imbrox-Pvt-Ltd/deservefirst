/**
 * Gift cards · events/index.ts
 * What this module tells the rest of the platform.
 *
 * Two, both declared in the manifest: a card was issued, and a card was
 * redeemed. Neither payload carries a code — an event is the least controlled
 * thing this module emits, and a bearer token in one would be spendable by
 * anything subscribed.
 * Layer: events.
 */

/** A card was created. The code is deliberately absent — see the file header. */
export interface GiftCardIssued {
  readonly cardId: string;
  readonly lastFour: string;
  readonly initialBalanceMinor: number;
  readonly currency: string;
}

/** A placed order spent part or all of a balance. */
export interface GiftCardRedeemed {
  readonly cardId: string;
  readonly amountMinor: number;
  readonly remainingMinor: number;
  readonly currency: string;
}
