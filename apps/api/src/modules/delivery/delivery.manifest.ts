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
  description: 'TODO: one sentence on what this module does for a merchant.',

  entitlementKey: 'delivery',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  // Declare only what this module actually supplies; each capability's contract
  // is validated at boot and a missing piece fails the load loudly (§31.7).
  capabilities: ['permissions'],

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
