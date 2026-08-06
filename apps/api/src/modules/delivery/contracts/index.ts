/**
 * Delivery · contracts/index.ts
 * The ONLY surface other modules may import. Publishing a type here is a
 * commitment; everything else is internal and unreachable by design (§14.1).
 * Layer: contracts (pure types).
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

/**
 * A delivery rate a merchant sets themselves.
 *
 * Lives under Settings rather than in the primary navigation, matching where a
 * merchant expects to find it: shipping is something configured once and
 * revisited, not a daily workspace.
 *
 * `countries` is the zone. The list shows it as a column because "which of my
 * rates covers France" is the question a merchant opens this page to answer,
 * and a rate whose zone is invisible has to be opened one at a time to find out.
 */
export const offlineShippingRateResource: ResourceDefinition = {
  name: 'OfflineShippingRate',
  entity: 'OfflineShippingRate',
  pluralName: 'Delivery rates',
  urlSegment: 'shipping-rates',
  aggregateRoot: 'OfflineShippingRate',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'name', type: 'string', required: true, filterable: true, searchable: true },
    { name: 'code', type: 'string', required: true, filterable: true },
    { name: 'description', type: 'text' },
    {
      name: 'basis',
      type: 'enum',
      values: ['flat', 'free', 'price_based', 'weight_based', 'pickup'],
      filterable: true,
    },
    { name: 'price', type: 'money', sortable: true },
    { name: 'countries', type: 'json' },
    { name: 'minValue', type: 'decimal' },
    { name: 'maxValue', type: 'decimal' },
    { name: 'active', type: 'boolean', filterable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'name', label: 'Rate', defaultVisible: true, position: 0 },
    { field: 'countries', label: 'Zone', defaultVisible: true, position: 1 },
    { field: 'price', label: 'Price', defaultVisible: true, position: 2 },
    { field: 'basis', label: 'Condition', defaultVisible: true, position: 3 },
    { field: 'active', label: 'Active', defaultVisible: true, position: 4 },
  ],
  permissions: { read: 'delivery.read', write: 'delivery.write', delete: 'delivery.write' },
};
