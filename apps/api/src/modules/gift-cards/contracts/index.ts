/**
 * Gift cards · contracts/index.ts
 * The only surface other modules may import.
 *
 * `GiftCard` carries `codeHash` and `lastFour` and no code, so a module that
 * imports this cannot serve one even by accident.
 * Layer: contracts (pure types).
 */

export type { GiftCard, GiftCardStatus, Redemption } from '../domain';
