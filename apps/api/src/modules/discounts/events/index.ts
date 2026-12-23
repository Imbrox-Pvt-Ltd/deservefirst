/**
 * Discounts · events/index.ts
 * The typed, versioned events this module emits. Other modules consume these
 * through contracts/ and never reach into the discount tables (§14.4).
 *
 * Declared in `discounts.manifest.ts` since the module was written, with no
 * constant naming it — so every emitter spelled the string itself.
 * Layer: events.
 */

export const DISCOUNT_EVENTS = {
  codeRedeemed: 'discounts.code.redeemed',
} as const;

export type DiscountEventType = (typeof DISCOUNT_EVENTS)[keyof typeof DISCOUNT_EVENTS];
