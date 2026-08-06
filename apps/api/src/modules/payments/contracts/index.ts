/**
 * Payments · contracts/index.ts
 * The ONLY surface other modules may import. Publishing a type here is a
 * commitment; everything else is internal and unreachable by design (§14.1).
 * Layer: contracts (pure types).
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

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

/**
 * A payment a merchant collects themselves.
 *
 * Under Settings for the same reason as delivery rates. `instructions` is the
 * field that matters and is required by the domain: a customer who picks bank
 * transfer and is shown nothing has no way to pay.
 */
export const offlinePaymentMethodResource: ResourceDefinition = {
  name: 'OfflinePaymentMethod',
  entity: 'OfflinePaymentMethod',
  pluralName: 'Manual payment methods',
  urlSegment: 'payment-methods',
  aggregateRoot: 'OfflinePaymentMethod',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'name', type: 'string', required: true, filterable: true, searchable: true },
    { name: 'instructions', type: 'text', required: true },
    { name: 'requiresApproval', type: 'boolean', filterable: true },
    { name: 'active', type: 'boolean', filterable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'name', label: 'Method', defaultVisible: true, position: 0 },
    { field: 'requiresApproval', label: 'Needs approval', defaultVisible: true, position: 1 },
    { field: 'active', label: 'Active', defaultVisible: true, position: 2 },
  ],
  permissions: { read: 'payments.read', write: 'payments.write', delete: 'payments.write' },
};
