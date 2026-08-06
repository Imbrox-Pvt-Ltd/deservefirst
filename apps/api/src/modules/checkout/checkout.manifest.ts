/**
 * Checkout · checkout.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's routes, API, permissions, events, settings and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 * Layer: manifest (declaration only; no logic).
 */

import type { ModuleManifest } from '@deservefirst/contracts';

export const checkoutManifest: ModuleManifest = {
  id: 'checkout',
  version: '0.1.0',
  label: 'Checkout',
  description: 'TODO: one sentence on what this module does for a merchant.',

  entitlementKey: 'checkout',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  // Declare only what this module actually supplies; each capability's contract
  // is validated at boot and a missing piece fails the load loudly (§31.7).
  capabilities: ['permissions'],

  permissions: [
    {
      key: 'checkout.read',
      label: 'View checkout',
      description: 'Open the checkout workspace and read its records.',
      categories: ['organization', 'store'],
    },
    {
      key: 'checkout.write',
      label: 'Manage checkout',
      description: 'Create, edit and delete checkout records.',
      categories: ['organization', 'store'],
    },
  ],

  lifecycle: { startup: 'lazy' },
};

export default checkoutManifest;
