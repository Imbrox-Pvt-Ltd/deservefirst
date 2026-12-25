/**
 * Auth · auth.manifest.ts
 * The identity module's manifest. Note the entity scopes: a User is platform-wide
 * and an Organization spans stores, so neither carries a store_id. Declaring that
 * honestly is what keeps the isolation guard enforcing a real boundary rather
 * than a fiction (ADR 0001 D8).
 * Layer: manifest (declaration only; no logic).
 */

import { PARTNER_FOCUSES, type ModuleManifest, type ResourceDefinition } from '@deservefirst/contracts';

const userResource: ResourceDefinition = {
  name: 'User',
  entity: 'User',
  pluralName: 'Users',
  urlSegment: 'users',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'email', type: 'string', required: true, unique: true, indexed: true, filterable: true, sortable: true, searchable: true },
    { name: 'firstName', type: 'string', filterable: true, sortable: true, searchable: true },
    { name: 'lastName', type: 'string', filterable: true, sortable: true, searchable: true },
    { name: 'status', type: 'enum', values: ['active', 'suspended', 'closed'], filterable: true, sortable: true },
    { name: 'secondaryEmail', type: 'string', visibility: 'private' },
    { name: 'emailVerifiedAt', type: 'datetime', sortable: true },
    { name: 'mfaEnabled', type: 'boolean', filterable: true },
    { name: 'locale', type: 'string' },
    { name: 'timeZone', type: 'string' },
    // Never public: this is the handle into the credential store.
    { name: 'providerRef', type: 'string', visibility: 'internal' },
    { name: 'passwordHash', type: 'text', visibility: 'internal' },
    { name: 'mfaSecret', type: 'text', visibility: 'internal' },
    { name: 'recoveryCodeHashes', type: 'json', visibility: 'internal' },
    /** The time step of the last authenticator code used: a code works once. */
    { name: 'mfaLastStep', type: 'integer', visibility: 'internal' },
    /** Wrong authenticator codes over all sign-ins, and when the last one came. */
    { name: 'mfaWrongCodes', type: 'integer', visibility: 'internal' },
    { name: 'mfaWrongAt', type: 'datetime', visibility: 'internal' },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'private' },
  screens: ['list', 'detail'],
  permissions: { read: 'organization.users.read', write: 'organization.users.manage' },
};

const storeResource: ResourceDefinition = {
  name: 'Store',
  entity: 'Store',
  pluralName: 'Stores',
  urlSegment: 'stores',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'handle', type: 'handle', required: true, unique: true, indexed: true, filterable: true, searchable: true },
    { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
    { name: 'businessEntityId', type: 'reference', references: 'BusinessEntity', filterable: true },
    { name: 'type', type: 'enum', values: ['live', 'development', 'client_transfer', 'password_protected'], filterable: true, sortable: true },
    { name: 'status', type: 'enum', values: ['active', 'paused', 'closed'], filterable: true, sortable: true },
    /**
     * Who a customer replies to.
     *
     * On the store rather than in the settings table because it is part of what
     * the store IS: the storefront's contact form, every transactional email and
     * the General screen all need the same answer, and a layered setting would
     * offer a platform-wide default for something no two stores share.
     */
    { name: 'contactEmail', type: 'string' },
    { name: 'contactPhone', type: 'string' },
    /**
     * Where the business is.
     *
     * Flat columns rather than a JSON blob: the country is what a tax rule, a
     * shipping zone and a payment provider each branch on, and a value that has
     * to be dug out of JSON is one no query can filter by.
     */
    { name: 'addressLine1', type: 'string' },
    { name: 'addressLine2', type: 'string' },
    { name: 'addressCity', type: 'string' },
    { name: 'addressProvince', type: 'string' },
    { name: 'addressPostalCode', type: 'string' },
    { name: 'addressCountryCode', type: 'string', filterable: true },
    { name: 'defaultLocale', type: 'string' },
    /**
     * Every language this store publishes in (**B51-004**).
     *
     * JSON rather than flat columns — the opposite of the address above, and
     * for the opposite reason: nothing filters or joins on "is French one of
     * this store's languages", the list is read whole every time, and the
     * alternative is a join table for what is a handful of tags per store.
     *
     * The default locale is not stored here twice. It is what a store publishes
     * in whether or not anyone has ever opened the languages card, so it is
     * folded in on read (`parseEnabledLocales`).
     */
    { name: 'locales', type: 'json' },
    { name: 'timeZone', type: 'string' },
    { name: 'baseCurrency', type: 'string', filterable: true },
    { name: 'featurePreviews', type: 'json' },
    /** Pictures, colours, words and profiles, for the theme. Written at `/auth/store-brand` alone. */
    { name: 'brand', type: 'json' },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'private' },
  screens: ['list', 'detail', 'create'],
  permissions: { read: 'stores.read', write: 'stores.create' },
};

const businessEntityResource: ResourceDefinition = {
  name: 'BusinessEntity',
  entity: 'BusinessEntity',
  pluralName: 'BusinessEntities',
  urlSegment: 'business-entities',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
    { name: 'countryCode', type: 'string', required: true, filterable: true, sortable: true },
    { name: 'companyType', type: 'string', filterable: true },
    { name: 'taxRegistrationId', type: 'string', visibility: 'private' },
    { name: 'archivedAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'private' },
  screens: ['list', 'detail', 'create'],
  permissions: { read: 'organization.read', write: 'organization.entities.manage' },
};

/**
 * The partner's own record.
 *
 * `private` visibility: this is not part of the public Admin API. A partner is
 * managed from the partner dashboard, and exposing it to store-scoped API
 * callers would let an app enumerate the agencies working on other merchants.
 */
const partnerResource: ResourceDefinition = {
  name: 'Partner',
  entity: 'Partner',
  pluralName: 'Partners',
  urlSegment: 'partners',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
    { name: 'status', type: 'enum', values: ['active', 'suspended', 'closed'], filterable: true, sortable: true },
    { name: 'payoutCurrency', type: 'string', filterable: true },
    { name: 'websiteUrl', type: 'string' },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'private' },
  screens: ['list', 'detail'],
  permissions: { read: 'partner.read', write: 'partner.manage' },
};

/** Identity tables carry no merchant content, so most toolkit features are off. */
const IDENTITY_TOOLKIT = {
  metafields: false,
  metaobjects: false,
  tags: false,
  savedViews: false,
  bulkActions: false,
  importExport: false,
  seo: false,
} as const;

export const authManifest: ModuleManifest = {
  id: 'auth',
  version: '0.1.0',
  initialRelease: 'public',
  label: 'Identity',
  description: 'Users, organizations, business entities, stores, memberships and roles.',

  entitlementKey: 'core',
  dependsOn: [{ module: 'core', type: 'required' }],

  capabilities: ['entities', 'resources', 'permissions', 'events'],

  entities: [
    // Platform scope: one global User per email, never duplicated per store.
    { name: 'User', tableName: 'users', scope: 'platform', toolkit: { ...IDENTITY_TOOLKIT, timeline: true, audit: true } },
    {
      name: 'Organization',
      tableName: 'organizations',
      scope: 'platform',
      toolkit: IDENTITY_TOOLKIT,
      fields: [
        { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
        { name: 'requireSecureSignIn', type: 'boolean' },
      ],
    },
    {
      name: 'Session',
      tableName: 'sessions',
      scope: 'platform',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'userId', type: 'reference', references: 'User', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', filterable: true },
        { name: 'organizationId', type: 'reference', references: 'Organization', filterable: true },
        // Stored hashed: a database disclosure must not yield a usable session.
        { name: 'refreshTokenHash', type: 'string', indexed: true, visibility: 'internal' },
        { name: 'deviceLabel', type: 'string' },
        { name: 'ipAddress', type: 'string', visibility: 'private' },
        { name: 'userAgent', type: 'text', visibility: 'private' },
        { name: 'lastSeenAt', type: 'datetime', sortable: true },
        { name: 'expiresAt', type: 'datetime', sortable: true, filterable: true },
        { name: 'revokedAt', type: 'datetime', filterable: true },
        /** A second step was given in this session. An organization can ask for that. */
        { name: 'secondStep', type: 'boolean', visibility: 'internal' },
        /** Organizations that ended this session while it was in another one's store. */
        { name: 'signedOutOf', type: 'json', visibility: 'internal' },
      ],
    },
    {
      name: 'LoginFlow',
      tableName: 'login_flows',
      scope: 'platform',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'rid', type: 'string', unique: true, indexed: true, filterable: true },
        { name: 'step', type: 'enum', values: ['lookup', 'password', 'signup', 'mfa', 'store-select', 'complete'] },
        // What the flow was opened to do. Settled at creation and never
        // re-read from the URL, so a visitor cannot switch it mid-flow.
        { name: 'intent', type: 'enum', values: ['store', 'partner'] },
        { name: 'email', type: 'string' },
        { name: 'userId', type: 'reference', references: 'User' },
        { name: 'returnPath', type: 'string' },
        { name: 'attempts', type: 'integer' },
        { name: 'expiresAt', type: 'datetime', filterable: true },
        { name: 'secondStep', type: 'boolean', visibility: 'internal' },
      ],
    },

    {
      name: 'VerificationToken',
      tableName: 'verification_tokens',
      scope: 'platform',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'userId', type: 'reference', references: 'User', indexed: true, filterable: true },
        {
          name: 'purpose',
          type: 'enum',
          values: ['email-verification', 'password-reset'],
          indexed: true,
          filterable: true,
        },
        // The hash, never the token. Indexed because redemption looks a token
        // up by it — the plaintext exists only in the email.
        { name: 'tokenHash', type: 'string', unique: true, indexed: true },
        { name: 'status', type: 'enum', values: ['pending', 'used', 'revoked'], filterable: true },
        { name: 'expiresAt', type: 'datetime', filterable: true },
        { name: 'usedAt', type: 'datetime' },
      ],
    },

    // Organization scope: these belong to an org and span its stores.
    { name: 'BusinessEntity', tableName: 'business_entities', scope: 'organization', toolkit: { ...IDENTITY_TOOLKIT, audit: true } },
    { name: 'Store', tableName: 'stores', scope: 'organization', toolkit: { ...IDENTITY_TOOLKIT, metafields: true, timeline: true, audit: true } },
    {
      name: 'Membership',
      tableName: 'memberships',
      scope: 'organization',
      toolkit: IDENTITY_TOOLKIT,
      fields: [
        { name: 'userId', type: 'reference', references: 'User', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', indexed: true, filterable: true },
        { name: 'status', type: 'enum', values: ['active', 'pending', 'undelivered', 'paused', 'revoked'], filterable: true },
        { name: 'invitedBy', type: 'reference', references: 'User' },
        // The link that opened this seat. One invitation may open several.
        { name: 'invitationId', type: 'string' },
      ],
    },
    {
      name: 'Role',
      tableName: 'roles',
      scope: 'organization',
      toolkit: IDENTITY_TOOLKIT,
      fields: [
        { name: 'storeId', type: 'reference', references: 'Store', filterable: true },
        { name: 'category', type: 'enum', values: ['organization', 'store', 'point-of-sale', 'partner'], filterable: true },
        { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
        { name: 'description', type: 'text' },
        { name: 'permissions', type: 'json' },
        { name: 'system', type: 'boolean', filterable: true },
        { name: 'grantsApproval', type: 'boolean' },
      ],
    },
    {
      name: 'RoleAssignment',
      tableName: 'role_assignments',
      scope: 'organization',
      toolkit: { ...IDENTITY_TOOLKIT, softDelete: false },
      fields: [
        { name: 'userId', type: 'reference', references: 'User', indexed: true, filterable: true },
        { name: 'roleId', type: 'reference', references: 'Role', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', filterable: true },
      ],
    },

    /** The addresses an organization lets in, for its apps or its people. */
    {
      name: 'NetworkPolicy',
      tableName: 'network_policies',
      scope: 'organization',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'allowedAddresses', type: 'json', visibility: 'private' },
        { name: 'appliesTo', type: 'enum', values: ['apps', 'people', 'everyone'], required: true },
        { name: 'enabled', type: 'boolean' },
      ],
    },
    /** Who came in and what they changed about access. Append-only, and dropped after 180 days. */
    {
      name: 'OrganizationActivity',
      tableName: 'organization_activity',
      scope: 'organization',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'actorId', type: 'reference', references: 'User' },
        { name: 'action', type: 'string', required: true },
        { name: 'subject', type: 'string' },
        { name: 'ipAddress', type: 'string', visibility: 'private' },
        { name: 'deviceLabel', type: 'string' },
      ],
    },

    // Partner scope: a top-level actor, deliberately not hung off Organization.
    // A partner owns no stores; its reach into each one is a separate grant that
    // the store's owner makes and can take back.
    {
      name: 'Partner',
      tableName: 'partners',
      scope: 'platform',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'ownerUserId', type: 'reference', references: 'User', indexed: true, filterable: true },
        { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
        { name: 'status', type: 'enum', values: ['active', 'suspended', 'closed'], filterable: true, sortable: true },
        { name: 'payoutCurrency', type: 'string', filterable: true },
        { name: 'websiteUrl', type: 'string' },
        /** What the organization says about itself. For its own owners only. */
        { name: 'focus', type: 'enum', values: PARTNER_FOCUSES, visibility: 'internal' },
        ...(
          [
            'countryCode', 'region', 'jobTitle', 'contactEmail', 'phone', 'address1', 'address2',
            'city', 'postalCode', 'linkedinUrl', 'facebookUrl',
          ] as const
        ).map((name) => ({ name, type: 'string' as const, visibility: 'internal' as const })),
        { name: 'agreedAt', type: 'datetime', visibility: 'internal' },
        // Owns the stores this partner builds. Null until the first of them.
        { name: 'organizationId', type: 'reference', references: 'Organization' },
      ],
    },
    {
      name: 'PartnerStaff',
      tableName: 'partner_staff',
      scope: 'platform',
      toolkit: IDENTITY_TOOLKIT,
      fields: [
        { name: 'partnerId', type: 'reference', references: 'Partner', indexed: true, filterable: true },
        { name: 'userId', type: 'reference', references: 'User', indexed: true, filterable: true },
        { name: 'role', type: 'enum', values: ['owner', 'admin', 'member'], filterable: true },
        { name: 'status', type: 'enum', values: ['active', 'invited', 'removed'], filterable: true },
      ],
    },
    {
      name: 'PartnerStoreLink',
      tableName: 'partner_store_links',
      scope: 'platform',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: true, audit: true },
      fields: [
        { name: 'partnerId', type: 'reference', references: 'Partner', indexed: true, filterable: true },
        { name: 'storeId', type: 'reference', references: 'Store', indexed: true, filterable: true },
        { name: 'status', type: 'enum', values: ['pending', 'active', 'paused', 'revoked'], filterable: true },
        { name: 'accessLevel', type: 'enum', values: ['full', 'limited'], filterable: true },
        { name: 'permissions', type: 'json' },
        { name: 'createdByPartner', type: 'boolean', filterable: true },
        { name: 'requestedAt', type: 'datetime', sortable: true },
        { name: 'decidedAt', type: 'datetime', sortable: true },
        // When the partner handed it over. After that nothing else here says they made it.
        { name: 'transferredAt', type: 'datetime' },
        { name: 'revokedReason', type: 'text' },
        // Given under a limit, by whom and when. Without it an approval opens nothing.
        { name: 'confirmedAt', type: 'datetime' },
        { name: 'confirmedBy', type: 'reference', references: 'User' },
      ],
    },

    /**
     * What an operator did to a store or a person, and why. Append-only.
     *
     * One table rather than each record's timeline: a timeline row needs a
     * store, a person has none, and "what has this operator done" spans both.
     */
    {
      name: 'OperatorAction',
      tableName: 'operator_actions',
      // The one question asked of it: one subject's history, newest first.
      indexes: [{ name: 'subject', fields: ['subjectType', 'subjectId', 'createdAt'] }],
      scope: 'platform',
      toolkit: { ...IDENTITY_TOOLKIT, timeline: false, softDelete: false },
      fields: [
        { name: 'actorId', type: 'reference', references: 'User', required: true, indexed: true, filterable: true },
        { name: 'action', type: 'string', required: true, filterable: true },
        { name: 'subjectType', type: 'enum', values: ['store', 'user', 'platform'], required: true, filterable: true },
        { name: 'subjectId', type: 'string', required: true, indexed: true, filterable: true },
        { name: 'reason', type: 'text', required: true },
        { name: 'fromStatus', type: 'string' },
        { name: 'toStatus', type: 'string' },
      ],
    },
  ],

  resources: [userResource, storeResource, businessEntityResource, partnerResource],

  permissions: [
    { key: 'organization.read', label: 'View organization', description: 'See organization details.', categories: ['organization'] },
    { key: 'organization.users.read', label: 'View users', description: 'See organization users.', categories: ['organization'] },
    { key: 'organization.users.manage', label: 'Manage users', description: 'Invite and remove users.', categories: ['organization'] },
    { key: 'organization.entities.manage', label: 'Manage business entities', description: 'Add and archive legal entities.', categories: ['organization'] },
    { key: 'stores.read', label: 'View stores', description: 'See stores in the organization.', categories: ['organization'] },
    { key: 'stores.create', label: 'Create stores', description: 'Create development and live stores.', categories: ['organization'] },

    /**
     * Declared late (**B82-008**): six permissions the seeded roles already
     * granted and auth's own routes already enforced, which no manifest named.
     *
     * `organization.manage` is the clearest case — `PATCH /auth/organization`
     * asserts it with `moduleId: 'auth'`, so this module was enforcing a
     * permission it had never declared. The categories are copied from the auth
     * catalogue the seeded roles are built from, so no role's GRANT changes.
     *
     * What DOES change, and is worth a reader's attention: a newly created
     * store's "Store administrator" role is composed from
     * `registry.permissions()` filtered by `isStoreGrantable`, and that helper
     * treats `organization` as a tenant category — so declaring these here puts
     * five organisation-scoped permissions into that store role, `stores.close`
     * and `stores.transfer` among them. That is not new behaviour invented
     * here: `organization.users.manage`, `stores.create` and three others above
     * already reach store roles by exactly the same route. It is the same
     * defect getting larger, and the fix belongs where the filter is chosen,
     * not in the categories — narrowing them here would make the manifest
     * disagree with the catalogue the seeded roles are built from, which is the
     * drift this batch exists to close. Filed rather than papered over.
     */
    { key: 'organization.manage', label: 'Manage the organization', description: 'Rename the organization and change the details every store under it inherits.', categories: ['organization'] },
    { key: 'organization.roles.manage', label: 'Manage roles', description: 'Create and edit the roles staff are given, and choose which permissions each role carries. Anyone holding this can widen their own access, so it is given sparingly.', categories: ['organization'] },
    { key: 'organization.security.manage', label: 'Manage the security policy', description: 'Require two-step sign-in, set how long a session lasts before it has to be renewed, and decide which actions need a second person to approve them.', categories: ['organization'] },
    { key: 'stores.close', label: 'Pause and close stores', description: 'Pause a store so it stops selling, or close it for good. Customers can no longer reach a closed store.', categories: ['organization'] },
    { key: 'stores.transfer', label: 'Transfer stores', description: 'Hand a store to a client or to another organization. The store, its records and its billing all move with it, and the organization handing it over loses access.', categories: ['organization'] },
    { key: 'store.staff.manage', label: 'Manage staff on this store', description: 'Invite somebody to work on this store, change what they are allowed to do, and remove them when they leave.', categories: ['store', 'organization'] },

    // Operators only: `platform` is not a tenant category, so no merchant role
    // can be granted one of these.
    { key: 'platform.stores.read', label: 'View every store', description: 'Find any store on the platform and see who owns it, its domains and which modules it can use.', categories: ['platform'] },
    { key: 'platform.stores.manage', label: 'Suspend and reactivate stores', description: 'Take a store offline, admin and storefront together, or bring it back. Every change needs a reason and is recorded.', categories: ['platform'] },
    { key: 'platform.users.read', label: 'View every user', description: 'Find any account on the platform and see which stores it belongs to.', categories: ['platform'] },
    { key: 'platform.users.manage', label: 'Suspend and reactivate users', description: 'Stop somebody signing in and end every session they have open, or let them back in. Every change needs a reason and is recorded.', categories: ['platform'] },

    // Held by partner staff, inside the partner — never by store staff.
    { key: 'partner.read', label: 'View partner', description: 'See the partner account and its client stores.', categories: ['partner'] },
    { key: 'partner.manage', label: 'Manage partner', description: 'Change partner details and payout settings.', categories: ['partner'] },
    { key: 'partner.staff.manage', label: 'Manage partner team', description: 'Invite and remove partner staff.', categories: ['partner'] },
    { key: 'partner.stores.request', label: 'Request store access', description: 'Ask a merchant for access to their store.', categories: ['partner'] },
    { key: 'partner.stores.create', label: 'Create client stores', description: 'Create development stores and transfer them to clients.', categories: ['partner'] },

    // Held by the STORE's own staff. This is the merchant's side of the gate:
    // approving a partner is something only the store can do, which is why the
    // permission lives here and not among the partner's.
    { key: 'store.partners.manage', label: 'Manage partner access', description: 'Approve, limit and revoke partner access to this store.', categories: ['store'] },
  ],

  events: [
    { type: 'auth.user.created', version: 1, label: 'User created', description: 'A user account was created.', direction: 'emits' },
    { type: 'auth.tenant.created', version: 1, label: 'Store created', description: 'A store was created; Core seeds defaults and modules react.', direction: 'emits' },
    { type: 'auth.membership.granted', version: 1, label: 'Membership granted', description: 'A user was given access to a store.', direction: 'emits' },
    { type: 'auth.membership.revoked', version: 1, label: 'Membership revoked', description: 'A user lost access to a store.', direction: 'emits' },
    { type: 'auth.partner.created', version: 1, label: 'Partner created', description: 'A partner account was created.', direction: 'emits' },
    { type: 'auth.partner-access.requested', version: 1, label: 'Partner requested store access', description: 'A partner asked a merchant for access to their store.', direction: 'emits' },
    { type: 'auth.partner-access.granted', version: 1, label: 'Partner access granted', description: 'A store owner let a partner in.', direction: 'emits' },
    { type: 'auth.partner-access.left', version: 1, label: 'Partner left a store', description: 'A partner withdrew a request or gave up its access to a store.', direction: 'emits' },
    { type: 'auth.partner-access.revoked', version: 1, label: 'Partner access revoked', description: 'A store owner removed a partner.', direction: 'emits' },
    { type: 'auth.store.transferred', version: 1, label: 'Store transferred', description: 'A partner handed a store to its client.', direction: 'emits' },
  ],

  lifecycle: { startup: 'eager' },
};

export default authManifest;
