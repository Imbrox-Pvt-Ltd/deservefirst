/**
 * Payments · payments.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's routes, API, permissions, events, settings and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 * Layer: manifest (declaration only; no logic).
 */

import type { ModuleManifest } from '@deservefirst/contracts';

import { offlinePaymentMethodResource } from './contracts';

export const paymentsManifest: ModuleManifest = {
  id: 'payments',
  version: '0.1.0',
  label: 'Payments',
  description: 'Payment providers a merchant installs, and the sessions that move money through them.',

  entitlementKey: 'payments',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  // Declare only what this module actually supplies; each capability's contract
  // is validated at boot and a missing piece fails the load loudly (§31.7).
  resources: [offlinePaymentMethodResource],

  routes: [
    { path: '/store/:handle/settings/payment-methods', screen: 'ListScreen', entity: 'OfflinePaymentMethod', permission: 'payments.read' },
    { path: '/store/:handle/settings/payment-methods/new', screen: 'CreateScreen', entity: 'OfflinePaymentMethod', permission: 'payments.write' },
    { path: '/store/:handle/settings/payment-methods/:id', screen: 'DetailScreen', entity: 'OfflinePaymentMethod', permission: 'payments.read' },
  ],

  navigation: [
    {
      /**
       * Under Settings, where the reference admin puts it and where a
       * merchant looks: this is configured once and revisited, not a daily
       * workspace.
       */
      id: 'payment-methods',
      label: 'Payments',
      labelKey: 'nav.settings.payments',
      path: '/store/:handle/settings/payment-methods',
      section: 'settings',
      position: 50,
      permission: 'payments.read',
    },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events'],

  entities: [
    {
      /**
       * A payment method an installed app supplies.
       *
       * The secret is what a callback is signed with, so nothing may read it
       * back after creation — see the `visibility: 'private'` note on webhook
       * secrets, which this follows for the same reason.
       */
      name: 'PaymentProvider',
      tableName: 'payment_providers',
      fields: [
        { name: 'appId', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, searchable: true },
        { name: 'methodKinds', type: 'json' },
        { name: 'currencies', type: 'json' },
        { name: 'countries', type: 'json' },
        { name: 'sessionUrl', type: 'string', required: true },
        // Never returned after creation. A leaked callback secret lets anybody
        // mark any payment as succeeded.
        { name: 'secret', type: 'string', required: true, visibility: 'private' },
        { name: 'testMode', type: 'boolean', filterable: true },
        { name: 'active', type: 'boolean', filterable: true },
      ],
    },
    {
      /**
       * A payment a merchant collects themselves — cash on delivery, bank
       * transfer, cheque. No provider, no callback; the platform fulfils it.
       */
      name: 'OfflinePaymentMethod',
      tableName: 'offline_payment_methods',
      fields: [
        { name: 'name', type: 'string', required: true, searchable: true },
        // Required: a customer shown no instructions has no way to pay.
        { name: 'instructions', type: 'text', required: true },
        { name: 'requiresApproval', type: 'boolean', filterable: true },
        { name: 'active', type: 'boolean', filterable: true },
      ],
    },
    {
      /**
       * One attempt to move money.
       *
       * `providerReference` is the provider's own id for it, kept so support
       * can match a row here to a row in their dashboard — which is the first
       * thing anybody asks when a payment is disputed.
       */
      name: 'PaymentSession',
      tableName: 'payment_sessions',
      fields: [
        { name: 'providerId', type: 'reference', references: 'PaymentProvider', indexed: true, filterable: true },
        { name: 'kind', type: 'enum', values: ['payment', 'refund', 'void', 'verification'], filterable: true },
        {
          name: 'status',
          type: 'enum',
          values: ['open', 'redirected', 'pending', 'resolved', 'rejected', 'expired'],
          filterable: true,
        },
        { name: 'amount', type: 'money' },
        { name: 'requestId', type: 'string', indexed: true, filterable: true },
        { name: 'providerReference', type: 'string', indexed: true, filterable: true },
        { name: 'rejectionReason', type: 'string', filterable: true },
        // The provider's own words, kept beside the narrowed reason so support
        // can read what actually happened.
        { name: 'providerMessage', type: 'text' },
        { name: 'redirectUrl', type: 'string' },
        { name: 'resolvedAt', type: 'datetime', sortable: true },
      ],
    },
  ],

  events: [
    { type: 'payments.session.resolved', version: 1, label: 'Payment resolved', description: 'A payment session succeeded.', direction: 'emits' },
    { type: 'payments.session.rejected', version: 1, label: 'Payment rejected', description: 'A payment session failed.', direction: 'emits' },
    { type: 'payments.session.pending', version: 1, label: 'Payment pending', description: 'A payment session is awaiting settlement.', direction: 'emits' },
  ],

  permissions: [
    {
      key: 'payments.read',
      label: 'View payments',
      description: 'Open the payments workspace and read its records.',
      categories: ['organization', 'store'],
    },
    {
      key: 'payments.write',
      label: 'Manage payments',
      description: 'Create, edit and delete payments records.',
      categories: ['organization', 'store'],
    },

    /**
     * Sending money back, and signing it off (**B82-008**).
     *
     * Both were granted by the seeded roles with no manifest declaring either.
     * They are declared here, rather than beside `orders.read` where the key
     * name suggests, because this is the module money actually moves through —
     * and because the orders manifest may not name a refund at all: ADR 0004
     * keeps order workflows in Phase 3 and its own test enforces that. A
     * permission has to be declared somewhere real, and a provider reversal is
     * genuinely this module's business.
     *
     * The two are separate on purpose. `orders.refund` raises one against a
     * request; `finance.credits.manage` signs it off and issues credit. A
     * merchant who wants two people on a refund needs them to be two
     * permissions.
     */
    {
      key: 'orders.refund',
      label: 'Send money back to a buyer',
      description:
        'Reverse a payment through the provider that took it, in full or in part, against a request that has already been paid.',
      categories: ['point-of-sale', 'store'],
    },
    {
      key: 'finance.credits.manage',
      label: 'Issue credits and approve refunds',
      description:
        'Put money back onto a buyer’s balance, and sign off a reversal somebody else raised. Kept apart from raising one so the two need not be the same person.',
      categories: ['organization', 'store'],
    },
  ],

  lifecycle: { startup: 'lazy' },
};

export default paymentsManifest;
