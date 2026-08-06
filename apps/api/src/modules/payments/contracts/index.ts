/**
 * Payments · contracts/index.ts
 * The ONLY surface other modules may import. Publishing a type here is a
 * commitment; everything else is internal and unreachable by design (§14.1).
 * Layer: contracts (pure types).
 */

/**
 * What another module needs to know about a payment provider.
 *
 * Published because checkout genuinely needs it: deciding whether a chosen
 * method can still take THIS payment is a question asked at the moment of
 * placing, and answering it anywhere else would mean checkout carrying its own
 * copy of the rules — which would then drift from the ones payments enforces.
 *
 * The session lifecycle is deliberately NOT published. How a payment advances
 * is the payments module's business, and a caller that could reach into it
 * would eventually advance a session itself.
 */
export type {
  PaymentMethodKind,
  ProviderRegistration,
  UnsupportedReason,
} from '../domain/provider';

export { supports } from '../domain/provider';
