/**
 * Delivery · delivery.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's routes, API, permissions, events, settings and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 * Layer: manifest (declaration only; no logic).
 */

import type { ModuleManifest } from '@deservefirst/contracts';

export const deliveryManifest: ModuleManifest = {
  id: 'delivery',
  version: '0.1.0',
  label: 'Delivery',
  description: 'How things get to a customer: the rates a merchant sets and the carriers that quote them.',

  entitlementKey: 'delivery',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  // Declare only what this module actually supplies; each capability's contract
  // is validated at boot and a missing piece fails the load loudly (§31.7).
  capabilities: ['entities', 'permissions'],

  entities: [
    {
      /**
       * A rate a merchant set themselves — flat, free over a threshold,
       * collection. Carrier apps register separately and their rates join the
       * same list at checkout.
       */
      name: 'OfflineShippingRate',
      tableName: 'offline_shipping_rates',
      fields: [
        // The identity a customer's saved choice is matched on, so renaming the
        // rate does not silently reselect a different service.
        { name: 'code', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, searchable: true },
        { name: 'description', type: 'text' },
        {
          name: 'basis',
          type: 'enum',
          values: ['flat', 'free', 'price_based', 'weight_based', 'pickup'],
          filterable: true,
        },
        { name: 'price', type: 'money' },
        // Inclusive at both ends — "free over £50" includes a £50 order.
        { name: 'minValue', type: 'decimal' },
        { name: 'maxValue', type: 'decimal' },
        { name: 'active', type: 'boolean', filterable: true },
      ],
    },
  ],

  permissions: [
    {
      key: 'delivery.read',
      label: 'View delivery',
      description: 'Open the delivery workspace and read its records.',
      categories: ['organization', 'store'],
    },
    {
      key: 'delivery.write',
      label: 'Manage delivery',
      description: 'Create, edit and delete delivery records.',
      categories: ['organization', 'store'],
    },
  ],

  lifecycle: { startup: 'lazy' },
};

export default deliveryManifest;
