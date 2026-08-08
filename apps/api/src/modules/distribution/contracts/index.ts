/**
 * Distribution · contracts/index.ts
 * What other modules may import from this one.
 *
 * The partner lead vocabulary lives in `@deservefirst/contracts` rather than
 * here, because the URL builder and the screens need it too and a second copy
 * is a second thing to keep in step. Re-exported so a module depending on
 * distribution asks distribution, not the URL package.
 * Layer: contracts.
 */

export { PARTNER_LEAD_KINDS, type PartnerLeadKind } from '@deservefirst/contracts';
