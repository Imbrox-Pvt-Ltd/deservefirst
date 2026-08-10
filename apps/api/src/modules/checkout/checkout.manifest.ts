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
  description: 'The last step between a basket and an order: address, delivery, payment.',

  entitlementKey: 'checkout',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  // Declare only what this module actually supplies; each capability's contract
  // is validated at boot and a missing piece fails the load loudly (§31.7).
  capabilities: ['entities', 'permissions', 'settings'],

  entities: [
    {
      /**
       * One customer's attempt to buy, in progress.
       *
       * Short-lived by design. A checkout that is neither placed nor abandoned
       * after a while is a customer who left, and keeping it forever would mean
       * holding an address somebody never finished giving us.
       */
      name: 'Checkout',
      tableName: 'checkouts',
      fields: [
        { name: 'token', type: 'string', required: true, indexed: true },
        { name: 'status', type: 'enum', values: ['open', 'placed', 'abandoned', 'expired'], filterable: true },
        { name: 'currency', type: 'string', required: true },
        { name: 'email', type: 'string', indexed: true },
        { name: 'shippingAddress', type: 'json' },
        { name: 'chosenRate', type: 'json' },
        { name: 'paymentProviderId', type: 'string', indexed: true },
        /**
         * The code a shopper typed, and what it took off.
         *
         * Both stored: the code so the confirmation and the order can name it,
         * and the amount because a percentage of THIS basket is a fact about
         * this basket — recomputing it later from a code whose rules may have
         * changed would quietly re-price an order somebody already agreed to.
         */
        { name: 'discountCode', type: 'string', indexed: true },
        { name: 'discountTotal', type: 'money' },
        /**
         * The gift card applied, and what it will pay.
         *
         * The card's ID rather than its code: a code is a bearer credential and
         * this row outlives the checkout. `lastFour` is what the page shows
         * back — enough for the shopper to recognise which card, useless to
         * anybody who reads the row.
         *
         * The amount is stored for the same reason the discount's is: what a
         * card would pay is a fact about this order at this moment, and a
         * balance that moved afterwards must not silently re-price it.
         */
        { name: 'giftCardId', type: 'string', indexed: true },
        { name: 'giftCardLastFour', type: 'string' },
        { name: 'giftCardTotal', type: 'money' },
        // Nullable on purpose: "not determined" is a state, not zero.
        { name: 'taxTotal', type: 'money' },
        { name: 'taxSource', type: 'string' },
        { name: 'requestId', type: 'string', indexed: true },
        { name: 'orderId', type: 'string', indexed: true },
      ],
    },
    {
      name: 'CheckoutLine',
      tableName: 'checkout_lines',
      fields: [
        { name: 'checkoutId', type: 'reference', references: 'Checkout', indexed: true, filterable: true },
        { name: 'productId', type: 'reference', references: 'Product', indexed: true },
        { name: 'variantId', type: 'reference', references: 'ProductVariant', indexed: true },
        { name: 'title', type: 'string' },
        { name: 'sku', type: 'string' },
        { name: 'quantity', type: 'integer' },
        { name: 'unitPrice', type: 'money' },
      ],
    },
  ],

  settings: [
    {
      /**
       * How this store determines tax, until a provider does.
       *
       * `none` is a merchant SAYING they owe none, which is a decision somebody
       * made — different from a zero nobody chose. Without this a store with no
       * tax provider could never complete a checkout, and the temptation would
       * be to default the figure to zero silently.
       */
      key: 'taxMode',
      label: 'Tax calculation',
      description: 'How this store works out tax. "Not applicable" is a decision, not a default.',
      // The settings SECTION id, which is lowercase — this said `Checkout`, so
      // the field never rendered and the Checkout screen looked empty while a
      // real, savable setting sat behind it. `settings-groups-resolve` now
      // fails the build on a group no section can show.
      group: 'checkout',
      section: 'Tax',
      kind: 'select',
      scope: 'store',
      defaultValue: 'none',
      options: [
        { value: 'none', label: 'Not applicable — this store owes no tax' },
        { value: 'provider', label: 'Calculated by a tax provider' },
      ],
      permission: 'checkout.write',
    },
  ],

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
