/**
 * Orders · orders.manifest.ts
 * Requests for quote. The third product module, and the first to depend on two
 * others — catalog for what is being asked about, customers for who is asking.
 * Both are reached only through their published contracts.
 *
 * What this manifest does NOT declare is the point: no payment capability, no
 * tax settings, no fulfilment events. ADR 0001 D10 defers those, and a manifest
 * that hinted at them would invite the half-built checkout the phasing exists to
 * prevent.
 * Layer: manifest (declaration only; no logic).
 */

import type { ModuleManifest } from '@deservefirst/contracts';

import { orderResource, requestResource } from './contracts';
import { FULFILMENT_STATUSES, PAYMENT_STATUSES } from './domain';

export const ordersManifest: ModuleManifest = {
  id: 'orders',
  version: '0.1.0',
  label: 'Requests',
  description: 'Requests for quote: what a buyer asked for, and what the merchant offered.',

  entitlementKey: 'orders',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
    // Required, both: a request is about products, from a customer. Without
    // either, this module has nothing to model.
    { module: 'catalog', type: 'required', capability: 'entities' },
    { module: 'customers', type: 'required', capability: 'entities' },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'settings', 'events', 'search', 'dashboards'],

  entities: [
    {
      name: 'Request',
      tableName: 'requests',
      // No SEO: a quote is never a public page.
      toolkit: { seo: false },
      moneyFields: ['subtotal'],
    },
    {
      /**
       * A record of an agreement that already happened.
       *
       * The financial columns are frozen at placement — see `domain/order.ts`.
       * They are not a view of the catalogue and must never be recomputed.
       */
      name: 'Order',
      tableName: 'orders',
      fields: [
        { name: 'reference', type: 'string', required: true, indexed: true, filterable: true, searchable: true },
        { name: 'customerId', type: 'reference', references: 'Customer', indexed: true, filterable: true },
        { name: 'email', type: 'string', required: true, indexed: true, searchable: true },
        { name: 'currency', type: 'string', required: true },
        { name: 'shippingAddress', type: 'json' },
        { name: 'shippingCode', type: 'string', filterable: true },
        { name: 'shippingName', type: 'string' },
        { name: 'subtotal', type: 'money' },
        /**
         * What a discount code took off, and WHICH code.
         *
         * Both, because either alone is useless. Without the amount an order's
         * own numbers do not add up — subtotal plus delivery plus tax was 4999
         * against a total of 4549, and the missing 450 was recorded nowhere.
         * Without the code, "who used TENOFF" is a question nobody can answer,
         * which is the whole point of running a promotion.
         *
         * The code is stored as text rather than a reference to the discount
         * row: an order is a record of what happened, and a merchant who later
         * deletes or renames a code must not thereby change what an order says
         * it charged.
         */
        { name: 'discountTotal', type: 'money' },
        {
          name: 'discountCode',
          type: 'string',
          indexed: true,
          filterable: true,
          searchable: true,
        },
        { name: 'shippingTotal', type: 'money' },
        { name: 'taxTotal', type: 'money' },
        { name: 'total', type: 'money', sortable: true },
        /**
         * What a gift card paid towards this order, and which card.
         *
         * Recorded for a reason the discount's amount is NOT: this one does not
         * change the total. An order with a $49.99 total and a $29.99 payment
         * session, and nothing saying where the other $20.00 came from, is one
         * nobody can reconcile — not the merchant chasing an unpaid balance,
         * not the customer reading their own receipt.
         *
         * `giftCardLastFour` rather than the card id, and never the code: the
         * order is a record a merchant reads, and four characters are enough to
         * match it to the card in the list. Storing the id would tie a
         * permanent record to a row a merchant may later delete; storing the
         * code would put spendable money in every order export.
         */
        { name: 'giftCardTotal', type: 'money' },
        { name: 'giftCardLastFour', type: 'string' },
        // Zero because a provider said so, and zero because nobody looked, are
        // the same number and different facts. Only one is defensible.
        { name: 'taxSource', type: 'string' },
        // No refunded state until the refund flow that sets it exists (ADR 0004).
        { name: 'paymentStatus', type: 'enum', values: [...PAYMENT_STATUSES], filterable: true },
        {
          name: 'fulfilmentStatus',
          type: 'enum',
          values: [...FULFILMENT_STATUSES],
          filterable: true,
        },
        { name: 'paymentSessionId', type: 'string', indexed: true },
        { name: 'placedAt', type: 'datetime', sortable: true, filterable: true },
      ],
    },
    {
      name: 'OrderLine',
      tableName: 'order_lines',
      fields: [
        { name: 'orderId', type: 'reference', references: 'Order', indexed: true, filterable: true },
        { name: 'productId', type: 'reference', references: 'Product', indexed: true },
        { name: 'variantId', type: 'reference', references: 'ProductVariant', indexed: true },
        // Copied, not referenced: renaming the product tomorrow must not change
        // what this order says the customer bought.
        { name: 'title', type: 'string', required: true },
        { name: 'sku', type: 'string', filterable: true },
        { name: 'quantity', type: 'integer' },
        { name: 'unitPrice', type: 'money' },
      ],
    },
    {
      name: 'RequestLine',
      tableName: 'request_lines',
      toolkit: { metafields: false, tags: false, savedViews: false, seo: false, importExport: false },
      moneyFields: ['listPrice', 'quotedPrice'],
      fields: [
        { name: 'requestId', type: 'reference', references: 'Request', indexed: true, filterable: true },
        { name: 'productId', type: 'reference', references: 'Product', indexed: true, filterable: true },
        { name: 'variantId', type: 'reference', references: 'ProductVariant', filterable: true },
        // Captured at request time so a later catalog change cannot rewrite what
        // the buyer actually asked for.
        { name: 'title', type: 'string', searchable: true },
        { name: 'sku', type: 'string', filterable: true, searchable: true },
        { name: 'quantity', type: 'integer', sortable: true },
        { name: 'listPrice', type: 'money' },
        { name: 'quotedPrice', type: 'money' },
        { name: 'position', type: 'integer', sortable: true },
        { name: 'note', type: 'text' },
      ],
    },
  ],

  resources: [
    orderResource,
    requestResource,
  ],

  routes: [
    { path: '/store/:handle/orders', screen: 'ListScreen', entity: 'Order', permission: 'orders.read' },
    { path: '/store/:handle/orders/:id', screen: 'DetailScreen', entity: 'Order', permission: 'orders.read' },
    { path: '/store/:handle/requests', screen: 'ListScreen', entity: 'Request', permission: 'orders.read' },
    { path: '/store/:handle/requests/new', screen: 'CreateScreen', entity: 'Request', permission: 'orders.manage' },
    { path: '/store/:handle/requests/:id', screen: 'DetailScreen', entity: 'Request', permission: 'orders.read' },
  ],

  navigation: [
    {
      /**
       * Its own entry, beside Requests rather than inside it.
       *
       * A request is something a merchant answers; an order is something they
       * fulfil. The reference admin keeps Orders as a top-level destination and
       * folds the pre-order states beneath it, and a merchant looking for
       * "where are my orders" should not have to know they were once requests.
       */
      id: 'orders-placed',
      label: 'Orders',
      labelKey: 'nav.store.orders',
      path: '/store/:handle/orders',
      section: 'primary',
      position: 9,
      permission: 'orders.read',
      // A new top-level rail row draws its own glyph or none at all — and a
      // row with no glyph sits at the label column, reading as a child of
      // whatever is above it. The entries that omit an icon here are the ones
      // that CLAIM a reference row and inherit its.
      icon: 'orders',
    },
    {
      // Claims the reference admin's "Orders" slot rather than sitting beside
      // it. This module IS that section — a buyer request is how an order
      // begins here — so contributing a separate entry produced two menu items
      // for one concept, which is worse than either name on its own.
      id: 'orders',
      label: 'Requests',
      labelKey: 'nav.store.requests',
      path: '/store/:handle/requests',
      section: 'primary',
      position: 10,
      permission: 'orders.read',
      // Of its own: orders stand right above it.
      icon: 'requests',
    },
  ],

  dashboards: [
    {
      id: 'orders.quoted-awaiting-answer',
      label: 'Quotes awaiting an answer',
      slot: 'growth',
      permission: 'orders.read',
      size: 'small',
      metric: 'quotedAwaitingAnswer',
      href: '/store/:handle/requests?query=status%3Aquoted',
      position: 10,
      description: 'Priced and sent. Nothing moves until the buyer replies.',
    },
    {
      id: 'orders.accepted',
      label: 'Accepted quotes',
      slot: 'analytics',
      permission: 'orders.read',
      size: 'small',
      metric: 'acceptedRequests',
      href: '/store/:handle/requests?query=status%3Aaccepted',
      position: 10,
    },
    {
      id: 'orders.declined',
      label: 'Declined',
      slot: 'analytics',
      permission: 'orders.read',
      size: 'small',
      metric: 'declinedRequests',
      href: '/store/:handle/requests?query=status%3Adeclined',
      position: 11,
      description: 'Worth reading before changing prices.',
    },
    {
      id: 'orders.awaiting-quote',
      label: 'Awaiting a quote',
      slot: 'home',
      permission: 'orders.read',
      size: 'small',
      metric: 'awaitingQuote',
      href: '/store/:handle/requests?query=status%3Asubmitted',
      position: 10,
      description: 'Submitted by a buyer and not yet priced.',
    },
  ],

  permissions: [
    { key: 'orders.read', label: 'View requests', description: 'Open the request list and read requests.', categories: ['organization', 'store', 'point-of-sale'] },
    { key: 'orders.manage', label: 'Manage requests', description: 'Create and edit requests.', categories: ['organization', 'store'] },
    { key: 'orders.quote', label: 'Send quotes', description: 'Price a request and send the quote to the buyer.', categories: ['organization', 'store'] },

    /**
     * Three acts on a request that has already been placed (**B82-008**).
     *
     * `orders.manage` above covers creating and editing a request while it is
     * still being put together. These are deliberately separate because each is
     * something a merchant may want to withhold on its own: the person who
     * packs the boxes is rarely the person allowed to cancel the sale. The
     * seeded store-administrator role already granted all of them from the auth
     * catalogue while no manifest declared them, and the categories are copied
     * from that catalogue so no role's grant changes.
     *
     * `orders.refund` is the fourth of the set and is NOT here. This manifest
     * may not name a refund at all — ADR 0004 keeps the workflows around an
     * order in Phase 3, and the module's own test enforces it — so the
     * permission is declared by `payments`, which is the module money actually
     * moves through. Declaring it here to keep the four together would have
     * meant quietly reopening a phase boundary to tidy up a list.
     */
    { key: 'orders.edit', label: 'Edit a placed request', description: 'Change the lines, quantities or prices on a request after the buyer has already sent it.', categories: ['point-of-sale', 'store'] },
    { key: 'orders.cancel', label: 'Cancel a request', description: 'Stop a request from going any further. Money already taken stays where it is until somebody sends it back.', categories: ['point-of-sale', 'store'] },
    { key: 'orders.fulfill', label: 'Fulfil a request', description: 'Mark what has been picked, packed and shipped, and print the labels that go with it.', categories: ['point-of-sale', 'store'] },
  ],

  settings: [
    {
      key: 'requestPrefix',
      label: 'Request number prefix',
      description: 'Shown to buyers, e.g. RFQ-1001.',
      group: 'general',
      section: 'Request numbering',
      kind: 'text',
      scope: 'store',
      defaultValue: 'RFQ-',
      permission: 'orders.manage',
    },
    {
      key: 'quoteValidityDays',
      label: 'Quote validity (days)',
      description: 'How long a quote stays acceptable. An open-ended quote is a price list.',
      group: 'general',
      section: 'Request numbering',
      kind: 'number',
      scope: 'store',
      defaultValue: 14,
      permission: 'orders.quote',
    },
  ],

  apiScopes: [
    {
      key: 'read_orders', label: 'View orders', family: 'Admin API', feature: 'Orders',
      access: 'read', description: 'Read orders and requests.',
      grants: ['orders.read'],
    },
    {
      key: 'write_orders', label: 'Manage orders', family: 'Admin API', feature: 'Orders',
      access: 'write', description: 'Create and change orders and requests.',
      grants: ['orders.read', 'orders.manage', 'orders.quote'],
    },
  ],

  functionPoints: [
    {
      key: 'orders.quote.validate',
      label: 'Validate a quote before it is sent',
      description:
        'Runs when a merchant sends a quote. Can refuse it with a reason the merchant sees.',
      /**
       * A broken function must not stop a merchant quoting.
       *
       * This is the decision that matters most about an extension point, and it
       * is `allow` because the alternative is a store that cannot send quotes
       * because a third party shipped a bug on a Friday. A module choosing
       * `deny` is choosing to let somebody else's code halt part of the store.
       */
      onFailure: 'allow',
      inputExample: '{"requestId":"req-1","subtotal":{"amount":"120.00","currency":"USD"},"lines":2}',
    },
  ],

  extensionSurfaces: [
    {
      key: 'orders.request.detail',
      label: 'Request detail — side panel',
      description: 'Renders beside a request, next to the merchant’s own quote.',
      /**
       * Everything an extension learns here, written out.
       *
       * Deliberately not the request itself. An extension that needs the line
       * items should ask for the scopes and read them through the API, where
       * the merchant approved it — passing them in silently would be a grant
       * nobody made.
       */
      context: ['requestId', 'subtotal', 'currency', 'lineCount'],
      actions: ['recalculate'],
    },
  ],

  events: [
    { type: 'orders.request.submitted', version: 1, label: 'Request submitted', description: 'A buyer submitted a request for quote.', direction: 'emits' },
    { type: 'orders.request.quoted', version: 1, label: 'Request quoted', description: 'A merchant sent a quote.', direction: 'emits' },
    { type: 'orders.request.accepted', version: 1, label: 'Request accepted', description: 'A buyer accepted a quote. Phase 2 turns this into an order.', direction: 'emits' },
    { type: 'orders.request.declined', version: 1, label: 'Request declined', description: 'A request was declined by either side.', direction: 'emits' },
  ],

  searchProviders: [
    {
      entity: 'Request',
      indexKey: 'requests',
      permission: 'orders.read',
      fields: ['reference', 'contactName', 'contactEmail'],
    },
  ],

  lifecycle: { startup: 'lazy' },
};

export default ordersManifest;
