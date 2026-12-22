/**
 * Gift cards · gift-cards.manifest.ts
 * Money a shop already took, waiting to be spent.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 *
 * `B24-004` recorded Gift cards as a **missing product** — no table, no module,
 * no screen, and a `soon()` placeholder on the store rail since the navigation
 * was written. This claims that placeholder with something real.
 *
 * The declaration worth reading is `code`, which is NOT here. A gift card code
 * is a bearer instrument: whoever holds the characters can spend the balance.
 * The resource declares `lastFour` and `codeHash`, and nothing anywhere serves
 * the code after the moment it is created — see `domain/index.ts`.
 * Layer: manifest (declaration only; no logic).
 */

import { storePaths, type ModuleManifest, type ResourceDefinition } from '@deservefirst/contracts';

const HANDLE = ':handle';

const giftCardResource: ResourceDefinition = {
  name: 'GiftCard',
  entity: 'GiftCard',
  pluralName: 'Gift cards',
  urlSegment: 'gift_cards',
  aggregateRoot: 'GiftCard',
  fields: [
    { name: 'id', type: 'id' },
    /**
     * The last four characters, in the clear. Enough for a merchant to match a
     * card to a customer's email, never enough to spend with.
     */
    {
      name: 'lastFour',
      type: 'string',
      required: true,
      filterable: true,
      searchable: true,
      description: 'The last four characters. The rest is not stored.',
    },
    /**
     * SHA-256 of the normalised code, and the only form the platform keeps.
     * Indexed because a shopper redeeming a card is a lookup by hash.
     */
    {
      name: 'codeHash',
      type: 'string',
      required: true,
      unique: true,
      indexed: true,
      description: 'The code is hashed on the way in and never served again.',
    },
    { name: 'initialBalanceMinor', type: 'integer', required: true, sortable: true },
    { name: 'balanceMinor', type: 'integer', required: true, sortable: true, filterable: true },
    { name: 'currency', type: 'string', required: true, filterable: true },
    {
      name: 'status',
      type: 'enum',
      values: ['active', 'disabled', 'used'],
      required: true,
      filterable: true,
      sortable: true,
      description: 'Derived from the balance, except `disabled`, which a merchant sets.',
    },
    { name: 'expiresAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'customerId', type: 'id', indexed: true, filterable: true },
    { name: 'note', type: 'string' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'lastFour', label: 'giftCards.column.code', defaultVisible: true, position: 0 },
    { field: 'balanceMinor', label: 'giftCards.column.balance', defaultVisible: true, position: 1 },
    { field: 'status', label: 'giftCards.column.status', defaultVisible: true, position: 2 },
    { field: 'expiresAt', label: 'giftCards.column.expires', defaultVisible: true, position: 3 },
  ],
  permissions: { read: 'giftCards.read', write: 'giftCards.manage', delete: 'giftCards.manage' },
};

export const giftCardsManifest: ModuleManifest = {
  id: 'gift-cards',
  version: '0.1.0',
  label: 'Gift cards',
  description: 'Balances a shop has already been paid for, spent down at checkout.',

  entitlementKey: 'giftCards',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events'],

  entities: [
    {
      name: 'GiftCard',
      tableName: 'gift_cards',
      /**
       * A store's own liability. A card issued by one shop is not spendable at
       * another, and an organisation-wide balance would be a different product
       * with different accounting behind it.
       */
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
    {
      name: 'GiftCardLedger',
      tableName: 'gift_card_ledger',
      /**
       * Append-only. A line is the history of a liability; editing one would
       * rewrite money the shop has already taken or already paid out.
       */
      scope: 'store',
      toolkit: {
        softDelete: false,
        metafields: false,
        metaobjects: false,
        tags: false,
        savedViews: false,
        importExport: false,
        seo: false,
      },
      fields: [
        { name: 'cardId', type: 'reference', references: 'GiftCard', required: true, indexed: true },
        { name: 'entryId', type: 'string', required: true, indexed: true },
        {
          name: 'kind',
          type: 'enum',
          values: ['issued', 'redeemed', 'refunded', 'adjusted'],
          required: true,
        },
        {
          name: 'account',
          type: 'enum',
          values: ['gift_card_liability', 'issuance', 'redemption', 'refund', 'adjustment'],
          required: true,
        },
        { name: 'debitMinor', type: 'integer', required: true },
        { name: 'creditMinor', type: 'integer', required: true },
      ],
    },
  ],

  resources: [giftCardResource],

  routes: [
    {
      path: storePaths.giftCards(HANDLE),
      screen: 'ListScreen',
      entity: 'GiftCard',
      permission: 'giftCards.read',
    },
  ],

  navigation: [
    {
      /**
       * Claims the `gift-cards` placeholder the store rail has drawn under
       * Products since the navigation was written — merging by id, the same way
       * files, catalogs and discounts each claimed theirs.
       */
      id: 'gift-cards',
      label: 'Gift cards',
      labelKey: 'nav.store.giftCards',
      path: storePaths.giftCards(HANDLE),
      surface: 'store',
      section: 'primary',
      parentId: 'products',
      position: 40,
      permission: 'giftCards.read',
    },
  ],

  permissions: [
    {
      key: 'giftCards.read',
      label: 'View gift cards',
      description: 'See gift cards and their balances.',
      categories: ['store'],
    },
    {
      key: 'giftCards.manage',
      label: 'Manage gift cards',
      description: 'Issue gift cards, adjust balances and turn cards off.',
      categories: ['store'],
    },
  ],

  events: [
    {
      type: 'gift-cards.card.issued',
      version: 1,
      label: 'Gift card issued',
      description: 'A gift card was created and its code shown once.',
      direction: 'emits',
    },
    {
      type: 'gift-cards.card.redeemed',
      version: 1,
      label: 'Gift card redeemed',
      description: 'A placed order spent part or all of a gift card balance.',
      direction: 'emits',
    },
  ],
};
