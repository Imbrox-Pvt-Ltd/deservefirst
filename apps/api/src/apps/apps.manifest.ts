/**
 * Apps · apps.manifest.ts
 * What the app platform declares: its tables, its permissions, its events.
 *
 * The scopes apps may request are NOT declared here. Each module declares its
 * own, because the module is what knows which of its data a scope opens — and a
 * central list would go stale the day somebody adds a module, in the direction
 * that quietly denies access rather than the one that grants it.
 * Layer: manifest.
 */

import type { ModuleManifest } from '@deservefirst/contracts';

/** App tables carry no merchant content, so most toolkit features are off. */
const APP_TOOLKIT = {
  metafields: false,
  metaobjects: false,
  tags: false,
  savedViews: false,
  bulkActions: false,
  importExport: false,
  seo: false,
} as const;

export const appsManifest: ModuleManifest = {
  id: 'apps',
  version: '0.1.0',
  label: 'Apps',
  description: 'Third-party apps, their installations, and the tokens they call with.',

  entitlementKey: 'core',
  dependsOn: [{ module: 'core', type: 'required' }],

  capabilities: ['entities', 'permissions', 'events'],

  entities: [
    {
      name: 'App',
      tableName: 'apps',
      // Platform scope: an app exists above any store, and is installed INTO
      // stores. Scoping the app itself to a store would mean one row per
      // install of the same software.
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'partnerId', type: 'reference', references: 'Partner', indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
        { name: 'status', type: 'enum', values: ['draft', 'published', 'suspended'], filterable: true },
        { name: 'distribution', type: 'enum', values: ['public', 'custom'], filterable: true },
        { name: 'appUrl', type: 'string' },
        { name: 'redirectUris', type: 'json' },
        { name: 'requestedScopes', type: 'json' },
        { name: 'clientId', type: 'string', unique: true, indexed: true, filterable: true },
        // Hashed, never stored in the clear: a database disclosure must not
        // hand somebody the ability to impersonate every installed app.
        { name: 'clientSecretHash', type: 'string', visibility: 'internal' },
        { name: 'clientSecretAt', type: 'datetime' },
        // Empty until somebody chose; it is chosen once.
        { name: 'distributionChosenAt', type: 'datetime' },
        { name: 'webhookUrl', type: 'string' },
        // Recoverable, because an HMAC cannot be computed from a digest.
        { name: 'webhookSecret', type: 'string', visibility: 'internal' },
        // Shown to the merchants who installed it, so "it stopped working" has
        // an answer without a support ticket each.
        { name: 'suspendedReason', type: 'text' },
        // One small drawing, rebuilt on the way in: a merchant's browser draws it.
        { name: 'navigationIcon', type: 'text', visibility: 'internal' },
      ],
    },
    {
      /**
       * What happened to an app, a row at a time and never changed.
       *
       * An installation says how things are now: installed again, it forgets the
       * first time. Its author asks what happened, and that has to be written
       * down as it does.
       */
      name: 'AppHistoryEvent',
      tableName: 'app_history',
      scope: 'platform',
      derived: true,
      toolkit: { ...APP_TOOLKIT, timeline: false, softDelete: false, audit: false },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', required: true },
        // Empty for what happens to the app itself and not on a store.
        { name: 'storeId', type: 'reference', references: 'Store' },
        { name: 'kind', type: 'string', required: true },
        // The name of a version, or why an app was suspended.
        { name: 'detail', type: 'text' },
      ],
      indexes: [
        { name: 'app', fields: ['appId', 'createdAt', 'id'] },
      ],
    },
    {
      name: 'AppInstallation',
      tableName: 'app_installations',
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', indexed: true, filterable: true },
        { name: 'status', type: 'enum', values: ['installed', 'paused', 'uninstalled'], filterable: true },
        // The merchant's answer, frozen at consent — not read back off the app,
        // which can change what it asks for at any time.
        { name: 'grantedScopes', type: 'json' },
        // Which release they said yes to. Null for installs predating versions.
        { name: 'versionId', type: 'string', indexed: true, filterable: true },
        { name: 'installedAt', type: 'datetime', sortable: true },
        { name: 'uninstalledAt', type: 'datetime', sortable: true },
      ],
    },
    {
      name: 'AppAuthorizationCode',
      tableName: 'app_authorization_codes',
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'code', type: 'string', unique: true, indexed: true },
        { name: 'appId', type: 'reference', references: 'App', indexed: true },
        { name: 'storeId', type: 'reference', references: 'Store', indexed: true },
        { name: 'userId', type: 'reference', references: 'User' },
        { name: 'redirectUri', type: 'string' },
        { name: 'scopes', type: 'json' },
        { name: 'tokenType', type: 'enum', values: ['online', 'offline'] },
        // The app's own CSRF token. Carried, never interpreted.
        { name: 'state', type: 'text' },
        { name: 'codeChallenge', type: 'string' },
        { name: 'codeChallengeMethod', type: 'string' },
        { name: 'expiresAt', type: 'datetime', filterable: true },
        /** Set on exchange. Its presence is what makes a code single-use. */
        { name: 'usedAt', type: 'datetime', filterable: true },
      ],
    },
    {
      name: 'AppToken',
      tableName: 'app_tokens',
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', indexed: true, filterable: true },
        { name: 'tokenType', type: 'enum', values: ['online', 'offline'], filterable: true },
        { name: 'userId', type: 'reference', references: 'User' },
        // Hashed for the same reason a password is: the database is not a place
        // to keep something that grants access on sight.
        { name: 'tokenHash', type: 'string', indexed: true, visibility: 'internal' },
        { name: 'scopes', type: 'json' },
        { name: 'expiresAt', type: 'datetime', filterable: true },
        { name: 'revokedAt', type: 'datetime', filterable: true },
      ],
    },

    {
      name: 'AppAutomationToken',
      tableName: 'app_automation_tokens',
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', indexed: true, filterable: true },
        { name: 'partnerId', type: 'reference', references: 'Partner', indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, searchable: true },
        // Hashed like every other credential: the database is not a place to
        // keep something that grants access on sight.
        { name: 'tokenHash', type: 'string', indexed: true, visibility: 'internal' },
        { name: 'capabilities', type: 'json' },
        { name: 'lastUsedAt', type: 'datetime', sortable: true },
        { name: 'expiresAt', type: 'datetime', filterable: true },
        { name: 'revokedAt', type: 'datetime', filterable: true },
      ],
    },
    {
      name: 'AppVersion',
      tableName: 'app_versions',
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, filterable: true, sortable: true },
        { name: 'message', type: 'text' },
        { name: 'status', type: 'enum', values: ['draft', 'released'], filterable: true },
        // The snapshot. Immutable once released — see `assertEditable`.
        { name: 'scopes', type: 'json' },
        { name: 'redirectUris', type: 'json' },
        { name: 'appUrl', type: 'string' },
        { name: 'webhookApiVersion', type: 'string', filterable: true },
        // What the app is called from this release on.
        { name: 'appName', type: 'string' },
        { name: 'createdBy', type: 'reference', references: 'User' },
        { name: 'releasedBy', type: 'reference', references: 'User' },
        { name: 'releasedAt', type: 'datetime', sortable: true, filterable: true },
      ],
    },
    {
      name: 'AppRequestLog',
      tableName: 'app_request_logs',
      scope: 'platform',
      // No timeline and no soft delete: a log IS the history, and a deleted-at
      // column on one only creates rows that are present but invisible.
      toolkit: { ...APP_TOOLKIT, timeline: false, softDelete: false, audit: false },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', indexed: true, filterable: true },
        { name: 'type', type: 'string', indexed: true, filterable: true },
        { name: 'method', type: 'string', filterable: true },
        { name: 'path', type: 'string', filterable: true },
        { name: 'status', type: 'integer', filterable: true, sortable: true },
        { name: 'durationMs', type: 'integer', sortable: true },
        { name: 'apiVersion', type: 'string', filterable: true },
        // Null unless the call used something scheduled for removal.
        { name: 'deprecation', type: 'text' },
        { name: 'at', type: 'datetime', indexed: true, sortable: true, filterable: true },
      ],
    },
    {
      name: 'AppScopeApproval',
      tableName: 'app_scope_approvals',
      scope: 'platform',
      toolkit: { ...APP_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'appId', type: 'reference', references: 'App', indexed: true, filterable: true },
        // Per SCOPE, not per app: approving an app to read customer contact
        // details is not approving it for everything else it may later ask for.
        { name: 'scope', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'status', type: 'enum', values: ['approved', 'denied'], filterable: true },
        { name: 'decidedBy', type: 'reference', references: 'User' },
        { name: 'reason', type: 'text' },
        { name: 'decidedAt', type: 'datetime', sortable: true },
      ],
    },
  ],

  permissions: [
    {
      key: 'platform.apps.suspend',
      label: 'Suspend an app',
      description: 'Stop an app across every store it is installed on.',
      categories: ['platform'],
    },
    {
      key: 'platform.apps.review',
      label: 'Review app scope requests',
      description: 'Approve or deny an app asking for a restricted scope.',
      categories: ['platform'],
    },
    {
      key: 'store.apps.manage',
      label: 'Install and remove apps',
      description: 'Approve what an app may reach, and remove it.',
      categories: ['store'],
    },
    {
      key: 'partner.apps.manage',
      label: 'Manage apps',
      description: 'Register apps and change what they ask merchants for.',
      categories: ['partner'],
    },

    /**
     * Four more the auth catalogue already granted and no manifest declared
     * (**B82-008**). They belong here because this module owns the App table —
     * its `status` is what a submission moves, and its listing fields are what
     * `apps.listing.manage` edits.
     *
     * `apps.manage` overlaps `store.apps.manage` above: both describe a
     * merchant installing and removing apps, under two names, and the labels
     * are written to be distinguishable on a roles screen rather than to hide
     * that. Collapsing them is a migration (roles in the database name the old
     * key), so it is not done here — see the gap register.
     */
    {
      key: 'apps.read',
      label: 'View installed apps',
      description: 'See which apps are installed on this store and what each one has been allowed to reach.',
      categories: ['point-of-sale', 'store', 'organization'],
    },
    {
      key: 'apps.manage',
      label: 'Add, configure and remove apps',
      description:
        'Install an app, agree to what it may reach, change its settings and remove it again. An installed app can read everything the merchant granted it, so this is effectively the power to share the store’s data.',
      categories: ['point-of-sale', 'store', 'organization'],
    },
    /**
     * `partner` ONLY, where the auth catalogue also says `organization`.
     *
     * The same deviation, for the same reason, as `themes.*` in the
     * distribution module: `isStoreGrantable` reads `organization` as a tenant
     * category, so keeping it would put "submit an app to the app store" into
     * every new store's administrator role. Listing software for sale is an
     * app author's act, never a shopkeeper's.
     */
    {
      key: 'apps.submit',
      label: 'Submit an app for review',
      description: 'Send an app to the platform to be reviewed before it can be listed for merchants to find.',
      categories: ['partner'],
    },
    {
      key: 'apps.listing.manage',
      label: 'Manage an app’s public listing',
      description: 'Write the name, description, screenshots and pricing a merchant reads before deciding to install.',
      categories: ['partner'],
    },
  ],

  events: [
    { type: 'apps.app.installed', version: 1, label: 'App installed', description: 'A merchant installed an app.', direction: 'emits' },
    { type: 'apps.app.uninstalled', version: 1, label: 'App uninstalled', description: 'A merchant removed an app; its tokens stop working.', direction: 'emits' },
    { type: 'apps.app.suspended', version: 1, label: 'App suspended', description: 'An operator stopped an app across every store.', direction: 'emits' },
    { type: 'apps.app.unsuspended', version: 1, label: 'App unsuspended', description: 'An operator let a suspended app run again.', direction: 'emits' },
    { type: 'apps.app.secret-rotated', version: 1, label: 'App secret replaced', description: 'Somebody who builds an app replaced its client secret.', direction: 'emits' },
    { type: 'apps.scopes.updated', version: 1, label: 'App scopes changed', description: 'A merchant changed what an installed app may reach.', direction: 'emits' },
  ],

  lifecycle: { startup: 'eager' },
};

export default appsManifest;
