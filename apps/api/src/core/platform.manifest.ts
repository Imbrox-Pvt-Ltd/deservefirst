/**
 * Core · platform.manifest.ts
 * Core's own entities, declared the same way a module declares its own.
 *
 * These four tables hold operator decisions, not tenant data: which modules the
 * platform permits, which each store has turned on, and the settings each level
 * has chosen. They belong to Core rather than to any module — a module cannot
 * own the switch that turns it off.
 *
 * Declaring them here rather than hand-writing DDL means `platform db:sync`
 * builds them from the same source as everything else, and the isolation checks
 * apply to them like any other table (§14.2).
 * Layer: core.
 */

import type { ModuleManifest } from '@deservefirst/contracts';

/**
 * Operator state, not business records: no metafields, no tags, no saved views.
 * Timeline stays ON — who turned a module off, and when, is exactly the question
 * asked after an incident.
 */
const OPERATOR_TOOLKIT = {
  metafields: false,
  metaobjects: false,
  tags: false,
  timeline: true,
  savedViews: false,
  seo: false,
  translations: false,
  importExport: false,
  softDelete: true,
} as const;

export const platformManifest: ModuleManifest = {
  id: 'platform',
  version: '1.0.0',
  initialRelease: 'public',
  label: 'Platform',
  description: 'Module availability and layered settings — the controls an operator uses.',
  // `permissions` was missing while three were already declared below. Nothing
  // broke — the registry collects permissions without consulting the capability
  // list — but the manifest was describing itself wrongly, and §31.7's reverse
  // check (content without its capability) does not yet cover permissions.
  capabilities: ['entities', 'dashboards', 'permissions'],
  // Core is never itself gated by a plan: the switch cannot live behind the
  // thing it switches, and a plan that "does not include" module availability
  // would make the platform unadministrable. The key exists because the
  // manifest contract requires one; nothing bills against it.
  entitlementKey: 'platform',
  dependsOn: [],

  /**
   * The set-up guide, on the store home.
   *
   * Declared by the platform rather than by a module because no single module
   * owns the question: the steps span catalog, content, payments and domains,
   * and giving it to any one of them would make that module the place every
   * future step has to be added.
   *
   * `full` width and position 0 — the reference's own home leads with this, and
   * a merchant on day one is not looking for a count of drafts.
   */
  dashboards: [
    {
      id: 'platform.setup',
      label: 'setup.title',
      slot: 'home',
      // The same permission the home itself needs; every step links somewhere
      // that enforces its own.
      permission: 'store.read',
      size: 'full',
      kind: 'checklist',
      steps: 'setup',
      position: 0,
    },
  ],

  entities: [
    {
      // Platform-wide module state. `handle` carries the module id, so the base
      // entity's unique index is exactly the constraint we want: one decision
      // per module, enforced by the schema rather than by hoping.
      name: 'PlatformModuleState',
      tableName: 'platform_module_states',
      scope: 'platform',
      toolkit: OPERATOR_TOOLKIT,
      fields: [
        { name: 'moduleId', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'enabled', type: 'boolean', filterable: true },
        // Which stores the module is released to. Null on a row written before
        // this existed and on one the terminal switch writes: `enabled` decides.
        { name: 'releaseState', type: 'enum', values: ['off', 'selected', 'public'], filterable: true },
        // Required when disabling: the person who finds a module missing is
        // never the person who turned it off.
        { name: 'reason', type: 'text' },
      ],
    },
    {
      /**
       * The stores a `selected` module is released to.
       *
       * Platform-scoped although every row names a store: it records what the
       * OPERATOR decided about that store, which the store may not edit.
       * `handle` is `moduleId:storeId`, so the base entity's unique index is
       * the constraint wanted — a store is on a module's list once.
       */
      name: 'PlatformModuleStore',
      tableName: 'platform_module_stores',
      scope: 'platform',
      toolkit: { ...OPERATOR_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'moduleId', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', required: true, indexed: true, filterable: true },
      ],
    },
    {
      /**
       * What a metafield MEANS, as distinct from what one holds.
       *
       * Values were already stored — every entity has a `<table>_metafields`
       * side table — but nothing recorded what they are, so nothing could say
       * which of them a storefront may show. The consequence was concrete: a
       * theme reading `product.metafields.…` could only be answered by handing
       * over every metafield on the product, cost prices and supplier notes
       * included.
       *
       * Store-scoped: two stores on the platform define their own custom data
       * independently, and a definition leaking across them would let one
       * merchant read another's field names.
       */
      name: 'MetafieldDefinition',
      tableName: 'metafield_definitions',
      toolkit: OPERATOR_TOOLKIT,
      fields: [
        // Which kind of record this attaches to — Product, Collection, Page…
        { name: 'ownerEntity', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'namespace', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'metafieldKey', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, searchable: true },
        { name: 'description', type: 'text' },
        { name: 'valueType', type: 'string', required: true, filterable: true },
        { name: 'validation', type: 'json' },

        /**
         * Whether a storefront may read this, and nothing more.
         *
         * `none` by default, and that default is the whole point. A merchant
         * who adds "cost price" or "supplier" must not have it appear on a
         * public page because nobody remembered to hide it — so visibility is
         * something a definition OPTS IN to, never something it falls out of.
         *
         * Named for what it grants rather than for a boolean, because the next
         * grant this needs is a written one and `storefrontVisible: true` has
         * nowhere to put it.
         */
        {
          name: 'storefrontAccess',
          type: 'enum',
          values: ['none', 'public_read'],
          filterable: true,
        },

        /**
         * Whether a merchant may edit it in the admin, or only read it.
         *
         * An app that owns a field usually wants merchants to see it and not
         * change it underneath the app's own logic.
         */
        {
          name: 'adminAccess',
          type: 'enum',
          values: ['merchant_read', 'merchant_read_write'],
          filterable: true,
        },

        // Category definitions are attached by taxonomy rather than declared by
        // the merchant, and an app's are owned by the app that installed it.
        { name: 'source', type: 'enum', values: ['merchant', 'category', 'app'], filterable: true },
        { name: 'categoryId', type: 'string', indexed: true, filterable: true },
        { name: 'translatable', type: 'boolean', filterable: true },
        { name: 'pinned', type: 'boolean', filterable: true },
        // Where it stands on a form. Without one it follows the ones that have.
        { name: 'position', type: 'integer' },
        // Whether lists can be narrowed and sorted by it, which costs a row a value.
        { name: 'filterable', type: 'boolean' },
        { name: 'uniqueValues', type: 'boolean' },
      ],
    },
    {
      name: 'StoreModuleState',
      tableName: 'store_module_states',
      toolkit: OPERATOR_TOOLKIT,
      fields: [
        { name: 'moduleId', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'enabled', type: 'boolean', filterable: true },
      ],
    },
    {
      // Registered by a store; delivered to by the platform. Store-scoped,
      // because who receives a store's events is the store's business.
      name: 'WebhookSubscription',
      tableName: 'webhook_subscriptions',
      toolkit: OPERATOR_TOOLKIT,
      fields: [
        { name: 'eventType', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'url', type: 'string', required: true },
        // Set when the endpoint belongs to an installed app; null for a store's
        // own integration. See `deliversTo` for why this must exist.
        { name: 'appId', type: 'string', indexed: true, filterable: true },
        // Never returned after creation — see the service.
        { name: 'secret', type: 'string', required: true, visibility: 'private' },
        { name: 'status', type: 'enum', values: ['active', 'paused', 'disabled'], filterable: true },
        { name: 'consecutiveFailures', type: 'integer' },
        { name: 'disabledReason', type: 'text' },
      ],
    },
    {
      // The outbox. Rows are written before anything is sent and KEPT after —
      // the history is the answer to "we never received it".
      name: 'WebhookDelivery',
      tableName: 'webhook_deliveries',
      toolkit: { ...OPERATOR_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'subscriptionId', type: 'reference', references: 'WebhookSubscription', indexed: true },
        { name: 'eventId', type: 'string', indexed: true, filterable: true },
        { name: 'eventType', type: 'string', indexed: true, filterable: true },
        { name: 'payload', type: 'text' },
        { name: 'status', type: 'enum', values: ['pending', 'delivered', 'failed', 'dead'], filterable: true },
        { name: 'attempts', type: 'integer' },
        { name: 'responseStatus', type: 'integer' },
        { name: 'error', type: 'text' },
        { name: 'nextAttemptAt', type: 'datetime', indexed: true, sortable: true },
        { name: 'deliveredAt', type: 'datetime', sortable: true },
      ],
    },
    {
      /**
       * Email waiting to be delivered, and what became of it.
       *
       * Platform-scoped: a password reset belongs to a person, not a store.
       * `sealedContent` is encrypted, because it holds a working link, and is
       * emptied as soon as the message is finished with.
       */
      name: 'MailMessage',
      tableName: 'mail_messages',
      scope: 'platform',
      toolkit: { ...OPERATOR_TOOLKIT, timeline: false, softDelete: false },
      indexes: [
        { name: 'due', fields: ['status', 'nextAttemptAt'] },
        { name: 'claims', fields: ['status', 'claimedUntil'] },
        { name: 'finished', fields: ['finishedAt'] },
      ],
      fields: [
        { name: 'kind', type: 'string', filterable: true },
        { name: 'recipient', type: 'string', required: true },
        { name: 'sealedContent', type: 'text' },
        { name: 'metadata', type: 'json' },
        { name: 'status', type: 'enum', values: ['pending', 'sending', 'sent', 'failed'], filterable: true },
        { name: 'attempts', type: 'integer' },
        { name: 'nextAttemptAt', type: 'datetime', sortable: true },
        // Who is sending it, and until when that is believed.
        { name: 'claimToken', type: 'string' },
        { name: 'claimedUntil', type: 'datetime' },
        // Set just before the message itself goes out. After it, a crash
        // leaves nobody knowing, so it is not sent again.
        { name: 'bodyStartedAt', type: 'datetime' },
        { name: 'errorCode', type: 'string', filterable: true },
        { name: 'error', type: 'text' },
        { name: 'responseStatus', type: 'integer' },
        { name: 'expiresAt', type: 'datetime' },
        { name: 'finishedAt', type: 'datetime', sortable: true },
      ],
    },
    {
      name: 'PlatformSetting',
      tableName: 'platform_settings',
      scope: 'platform',
      toolkit: OPERATOR_TOOLKIT,
      fields: [
        { name: 'settingKey', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'value', type: 'json' },
      ],
    },
    {
      name: 'StoreSetting',
      tableName: 'store_settings',
      toolkit: OPERATOR_TOOLKIT,
      fields: [
        { name: 'settingKey', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'value', type: 'json' },
      ],
    },
    {
      /**
       * How somebody looks at a list, saved under a name: one person's, in one
       * store. `handle` is a hash of the person, the list and the name, so the
       * base entity's unique index allows one name once.
       */
      name: 'ListView',
      tableName: 'list_views',
      toolkit: { ...OPERATOR_TOOLKIT, timeline: false, softDelete: false },
      indexes: [{ name: 'mine', fields: ['userId', 'listKey'] }],
      fields: [
        { name: 'userId', type: 'reference', references: 'User', required: true },
        { name: 'listKey', type: 'string', required: true },
        { name: 'name', type: 'string', required: true },
        // The search words, filters and order, each checked by itself. Never an address.
        { name: 'content', type: 'json' },
      ],
    },
  ],

  /**
   * The store-wide permissions, declared here because no module owns them.
   *
   * These five were granted by the seeded roles and enforced by Core's own
   * routes, and no manifest declared any of them (**B82-008**). The categories
   * are copied from the auth catalogue the seeded roles are built from, so
   * declaring them states what was already being granted rather than widening
   * or narrowing anybody's access.
   *
   * `store.read` is the one that was costing the most: it guards the rail rows
   * that belong to no module — Home, Growth, Markets, Finance, Analytics — and
   * a new store's administrator role is composed from the registry, so a
   * permission no manifest declared never reached the role and the rows it
   * guards never rendered.
   */
  permissions: [
    {
      key: 'store.read',
      label: 'Open the store admin',
      description:
        'Get into this store at all, and see its Home. Without it the menu has nothing in it to open.',
      categories: ['store', 'organization'],
    },
    {
      key: 'store.settings.read',
      label: 'View store settings',
      description:
        'See how this store is set up: its name and address, the currencies and languages it sells in, and which features are switched on.',
      categories: ['store', 'organization'],
    },
    {
      key: 'store.settings.manage',
      label: 'Change store settings',
      description:
        'Edit those settings, and switch a feature on or off for this store. A change here applies to everyone working in it, not only to you.',
      categories: ['store', 'organization'],
    },
    {
      key: 'store.activity.read',
      label: 'View the activity log',
      description:
        'Read what has been done in this store, by whom and when. This is the record an incident gets reconstructed from, so it is kept even when the thing it describes is deleted.',
      categories: ['store', 'organization'],
    },
    {
      key: 'analytics.read',
      label: 'View reports and dashboards',
      description:
        'Open Analytics and Growth and read the numbers behind the store — sales over time, where visitors came from, what sold. Reading only: nothing here changes an order, a product or a price.',
      categories: ['point-of-sale', 'store', 'organization'],
    },
    {
      key: 'platform.modules.manage',
      label: 'Enable and disable modules platform-wide',
      description:
        'Turn a module off for every store at once. This overrides every store setting and cannot be undone from a store.',
      // Operators only. This was `organization`, which made it grantable to a
      // merchant's own owner role — and the seed granted it, so one store owner
      // could disable a module for every store on the platform.
      categories: ['platform'],
    },
    {
      key: 'store.webhooks.manage',
      label: 'Manage webhook endpoints',
      description: 'Register where this store\'s events are delivered, and replay a delivery.',
      categories: ['organization', 'store'],
    },
    {
      key: 'platform.settings.manage',
      label: 'Set platform-wide setting defaults',
      description: 'Change the default a store inherits when it has not chosen its own.',
      // Operators only, for the same reason as the module switch above.
      categories: ['platform'],
    },
  ],
};
