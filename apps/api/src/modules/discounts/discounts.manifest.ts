/**
 * Discounts · discounts.manifest.ts
 * Codes a shopper types at checkout, and what they take off.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 *
 * `B24-004` recorded Discounts as a **missing product** rather than missing
 * chrome: there was no table, no module and no screen. This is the product.
 *
 * The line this module walks: a discount that a merchant can create and nothing
 * can apply is a list of strings pretending to be a feature. So the domain
 * carries an `evaluate` that answers what a checkout asks — does this code
 * apply to this basket, and for how much — and the checkout uses it. Nothing
 * here shows a redemption chart, because redemptions are counted only when an
 * order is actually placed.
 * Layer: manifest (declaration only; no logic).
 */

import { storePaths, type ModuleManifest, type ResourceDefinition } from '@deservefirst/contracts';

const HANDLE = ':handle';

const discountResource: ResourceDefinition = {
  name: 'Discount',
  entity: 'Discount',
  pluralName: 'Discounts',
  urlSegment: 'discounts',
  aggregateRoot: 'Discount',
  fields: [
    { name: 'id', type: 'id' },
    {
      name: 'code',
      type: 'string',
      required: true,
      unique: true,
      indexed: true,
      filterable: true,
      sortable: true,
      searchable: true,
      description: 'Upper-cased on the way in — a code is not case-sensitive to the person typing it.',
    },
    { name: 'kind', type: 'enum', values: ['percentage', 'fixed'], required: true, filterable: true },
    {
      name: 'value',
      type: 'integer',
      required: true,
      description: 'Percentage points for `percentage`; minor units for `fixed`.',
    },
    { name: 'currency', type: 'string', description: 'Required for a fixed amount; null for a percentage.' },
    { name: 'status', type: 'enum', values: ['draft', 'active', 'archived'], required: true, filterable: true, sortable: true },
    { name: 'startsAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'endsAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'minimumSubtotalMinor', type: 'integer' },
    { name: 'usageLimit', type: 'integer' },
    /**
     * Counted when an order is PLACED, never when a code is typed. A number
     * that rose on every failed attempt would be a redemption figure a merchant
     * makes decisions on and that means nothing.
     */
    { name: 'usageCount', type: 'integer', sortable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'code', label: 'discounts.column.code', defaultVisible: true, position: 0 },
    { field: 'kind', label: 'discounts.column.kind', defaultVisible: true, position: 1 },
    { field: 'status', label: 'discounts.column.status', defaultVisible: true, position: 2 },
    { field: 'usageCount', label: 'discounts.column.used', defaultVisible: true, position: 3 },
  ],
  permissions: { read: 'discounts.read', write: 'discounts.manage', delete: 'discounts.manage' },
};

export const discountsManifest: ModuleManifest = {
  id: 'discounts',
  version: '0.1.0',
  label: 'Discounts',
  description: 'Codes a shopper types at checkout, and what comes off the basket.',

  entitlementKey: 'discounts',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events'],

  entities: [
    {
      name: 'Discount',
      tableName: 'discounts',
      // A store's own codes. An organisation-wide code would be a different
      // product — one shop's promotion is not another's.
      scope: 'store',
      toolkit: {
        softDelete: true,
        metafields: false,
        metaobjects: false,
        tags: false,
        savedViews: false,
        importExport: false,
        seo: false,
      },
    },
  ],

  resources: [discountResource],

  routes: [
    { path: storePaths.discounts(HANDLE), screen: 'ListScreen', entity: 'Discount', permission: 'discounts.read' },
  ],

  navigation: [
    {
      /**
       * Claims the Discounts row the store rail has drawn as a placeholder
       * since it was written — the same merge-by-id the files and catalogs
       * modules use, rather than adding a second row beside it.
       */
      id: 'discounts',
      label: 'Discounts',
      labelKey: 'nav.store.discounts',
      path: storePaths.discounts(HANDLE),
      surface: 'store',
      section: 'primary',
      position: 60,
      permission: 'discounts.read',
      icon: 'discounts',
    },
  ],

  permissions: [
    { key: 'discounts.read', label: 'View discounts', description: 'See discount codes.', categories: ['store'] },
    { key: 'discounts.manage', label: 'Manage discounts', description: 'Create and change discount codes.', categories: ['store'] },
  ],

  events: [
    {
      type: 'discounts.code.redeemed',
      version: 1,
      label: 'Discount redeemed',
      description: 'A placed order used a discount code.',
      direction: 'emits',
    },
  ],
};
