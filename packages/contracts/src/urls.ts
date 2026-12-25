/**
 * Contracts · urls.ts
 * The canonical URL map (§8.4, §8.5, §24). Every path shape here was verified
 * against the reference product capture (PLAN/01 §3) and is the single source of
 * truth for both the frontend route tree and the backend route registry — they
 * derive from this file, so they cannot drift (§24.1).
 * Layer: contracts (pure, no framework).
 *
 * Conventions, applied verbatim everywhere:
 *   list    /{resource}
 *   create  /{resource}/new
 *   detail  /{resource}/{id}
 *   nested  /{resource}/{id}/{sub}
 *   core settings   /settings/{section}
 *   module settings /settings/{module}
 * The store lives in the path; the person lives on accounts.; the partner on
 * partners.; the developer on dev.; and the tenant travels in the token for API
 * calls, never in the API path.
 */

/** Every host in the platform (PLAN/01 §2). */
export type HostKey =
  | 'marketing'
  | 'accounts'
  | 'admin'
  | 'partners'
  | 'developers'
  | 'api'
  | 'storefront';

// ---------------------------------------------------------------------------
// Unauthenticated / identity — marketing host
// ---------------------------------------------------------------------------

export const authPaths = {
  home: () => '/',
  login: (options?: { loginHint?: string; returnPath?: string }) => {
    const params = new URLSearchParams();
    if (options?.loginHint) params.set('login_hint', options.loginHint);
    if (options?.returnPath) params.set('returnPath', options.returnPath);
    const query = params.toString();
    return query ? `/login?${query}` : '/login';
  },
  /** Step 2 of the login chain; `rid` correlates every step of one attempt. */
  loginLookup: (rid: string) => `/login/lookup?rid=${encodeURIComponent(rid)}`,
  loginTwoFactor: (rid: string, method: 'app' | 'sms' | 'email' = 'app') =>
    `/login/two-factor/${method}?rid=${encodeURIComponent(rid)}`,
  logout: () => '/logout',
  signup: () => '/signup',
  passwordForgot: () => '/password/forgot',
  passwordReset: (token: string) => `/password/reset/${token}`,
  verifyEmail: (token: string) => `/verify-email/${token}`,
  acceptInvite: (token: string) => `/invite/${token}`,
  oauthStart: (provider: string) => `/oauth/${provider}`,
  oauthCallback: (provider: string) => `/oauth/${provider}/callback`,
  /** Step-up verification when an action needs fresh proof of identity. */
  challenge: (token: string) => `/challenges/user_verification?token=${encodeURIComponent(token)}`,
} as const;

// ---------------------------------------------------------------------------
// The person — accounts host. Spans every store the user belongs to.
// ---------------------------------------------------------------------------

export const accountPaths = {
  overview: (accountId: string) => `/accounts/${accountId}`,
  personal: (accountId: string) => `/accounts/${accountId}/personal`,
  security: (accountId: string) => `/accounts/${accountId}/security`,
  /** 2FA enrolment is deep-linked by fragment, as the reference product does. */
  enrollTwoFactor: (accountId: string) => `/accounts/${accountId}/security#enroll_tfa`,
  passkeys: (accountId: string) => `/accounts/${accountId}/security/passkeys`,
  sessions: (accountId: string) => `/accounts/${accountId}/sessions`,
  notifications: (accountId: string) => `/accounts/${accountId}/notifications`,
  connectedAccounts: (accountId: string) => `/accounts/${accountId}/connected-accounts`,
  stores: (accountId: string) => `/accounts/${accountId}/stores`,
  createStore: (accountId: string) => `/accounts/${accountId}/stores/new`,
  close: (accountId: string) => `/accounts/${accountId}/close`,
} as const;

// ---------------------------------------------------------------------------
// The organization — admin host, above any single store.
// ---------------------------------------------------------------------------

export const organizationPaths = {
  root: (orgId: string) => `/organization/${orgId}`,
  details: (orgId: string) => `/organization/${orgId}/settings/organization-details`,
  users: (orgId: string) => `/organization/${orgId}/settings/organization-account`,
  user: (orgId: string, userId: string) =>
    `/organization/${orgId}/settings/organization-account/${userId}`,
  addUser: (orgId: string) => `/organization/${orgId}/settings/organization-account/new`,
  roles: (orgId: string) => `/organization/${orgId}/settings/organization-account/roles`,
  addRole: (orgId: string) => `/organization/${orgId}/settings/organization-account/roles/new`,
  role: (orgId: string, roleId: string) =>
    `/organization/${orgId}/settings/organization-account/roles/${roleId}`,
  security: (orgId: string) => `/organization/${orgId}/settings/organization-account/security`,
  networkPolicies: (orgId: string) => `/organization/${orgId}/settings/network-policies`,
  businessEntities: (orgId: string) => `/organization/${orgId}/settings/business-entities`,
  businessEntity: (orgId: string, entityId: string) =>
    `/organization/${orgId}/settings/business-entities/${entityId}`,
  partnerProgram: (orgId: string) => `/organization/${orgId}/settings/partner-program`,
  createStore: (orgId: string) => `/store-create/organization/${orgId}`,
  /** For somebody whose organization is not known, or who has none yet. */
  createFirstStore: () => '/store-create',
} as const;

// ---------------------------------------------------------------------------
// The store — admin host. One store at a time, all modules.
// ---------------------------------------------------------------------------

const store = (handle: string) => `/store/${handle}`;

export const storePaths = {
  root: store,
  search: (h: string) => `${store(h)}/search`,
  notifications: (h: string) => `${store(h)}/notifications`,
  activity: (h: string) => `${store(h)}/activity`,

  // Orders
  orders: (h: string) => `${store(h)}/orders`,
  order: (h: string, id: string) => `${store(h)}/orders/${id}`,
  draftOrders: (h: string) => `${store(h)}/draft_orders`,
  draftOrderNew: (h: string) => `${store(h)}/draft_orders/new`,
  draftOrder: (h: string, id: string) => `${store(h)}/draft_orders/${id}`,
  shippingLabels: (h: string) => `${store(h)}/shipping_labels`,
  abandonedCheckouts: (h: string) => `${store(h)}/checkouts`,

  // Products
  products: (h: string) => `${store(h)}/products`,
  productNew: (h: string) => `${store(h)}/products/new`,
  product: (h: string, id: string) => `${store(h)}/products/${id}`,
  productVariant: (h: string, id: string, variantId: string) =>
    `${store(h)}/products/${id}/variants/${variantId}`,
  productVariantNew: (h: string, id: string) => `${store(h)}/products/${id}/variants/new`,
  collections: (h: string) => `${store(h)}/collections`,
  collectionNew: (h: string) => `${store(h)}/collections/new`,
  collection: (h: string, id: string) => `${store(h)}/collections/${id}`,
  inventory: (h: string, locationId?: string) =>
    locationId
      ? `${store(h)}/products/inventory?location_id=${locationId}`
      : `${store(h)}/products/inventory`,
  purchaseOrders: (h: string) => `${store(h)}/purchase_orders`,
  purchaseOrderNew: (h: string) => `${store(h)}/purchase_orders/new`,
  purchaseOrder: (h: string, id: string) => `${store(h)}/purchase_orders/${id}`,
  transfers: (h: string) => `${store(h)}/transfers`,
  transferNew: (h: string) => `${store(h)}/transfers/new`,
  transfer: (h: string, id: string) => `${store(h)}/transfers/${id}`,
  giftCards: (h: string) => `${store(h)}/gift_cards`,

  /**
   * Requests (the RFQ object). These routes have existed since Phase-1 commerce
   * shipped request-only; they were simply never declared here, so every caller
   * built the path itself and the grammar could not be checked against them.
   */
  requests: (h: string) => `${store(h)}/requests`,
  requestNew: (h: string) => `${store(h)}/requests/new`,
  request: (h: string, id: string) => `${store(h)}/requests/${id}`,

  // Customers
  customers: (h: string) => `${store(h)}/customers`,
  customerNew: (h: string) => `${store(h)}/customers/new`,
  customer: (h: string, id: string) => `${store(h)}/customers/${id}`,
  customerSegments: (h: string) => `${store(h)}/customers/segments`,
  customerSegmentNew: (h: string) => `${store(h)}/customers/segments/new`,
  customerSegment: (h: string, id: string) => `${store(h)}/customers/segments/${id}`,
  companies: (h: string) => `${store(h)}/companies`,
  companyNew: (h: string) => `${store(h)}/companies/new`,
  company: (h: string, id: string) => `${store(h)}/companies/${id}`,

  // Other primary sections
  growth: (h: string) => `${store(h)}/growth`,
  discounts: (h: string) => `${store(h)}/discounts`,
  markets: (h: string) => `${store(h)}/markets`,
  finance: (h: string) => `${store(h)}/finance`,
  analytics: (h: string) => `${store(h)}/analytics`,

  // Content
  content: (h: string) => `${store(h)}/content`,
  metaobjects: (h: string) => `${store(h)}/content/metaobjects`,
  /** A type is named by its key. An id is understood too, for where only that is known. */
  metaobjectEntries: (h: string, type: string) =>
    `${store(h)}/content/metaobjects/entries/${encodeURIComponent(type)}`,
  metaobjectEntry: (h: string, type: string, entryId: string) =>
    `${store(h)}/content/metaobjects/entries/${encodeURIComponent(type)}/${entryId}`,
  /**
   * Catalogs a partner has published to this store.
   *
   * Under Products because what lands is products — a merchant looking for
   * "where did these come from" is already in their catalogue.
   */
  partnerCatalogs: (h: string) => `${store(h)}/products/partner-catalogs`,
  pages: (h: string) => `${store(h)}/pages`,
  pageNew: (h: string) => `${store(h)}/pages/new`,
  page: (h: string, id: string) => `${store(h)}/pages/${id}`,
  files: (h: string) => `${store(h)}/content/files`,
  file: (h: string, id: string) => `${store(h)}/content/files/${id}/edit`,
  /**
   * Blog posts and menus live under `content/`, matching the reference admin.
   *
   * They were `/blogs` and `/navigation`, which put two Content children
   * outside `content/` and gave menus a segment that did not match its own
   * label. Theme and app authors navigate by muscle memory and by these paths;
   * a divergent admin URL is a divergence every tool built on top inherits
   * (gaps B02-001, B02-002).
   *
   * The old paths still resolve, by `MOVED_PATHS`.
   */
  articles: (h: string) => `${store(h)}/content/articles`,
  articleNew: (h: string) => `${store(h)}/content/articles/new`,
  article: (h: string, id: string) => `${store(h)}/content/articles/${id}`,
  blogs: (h: string) => `${store(h)}/content/blogs`,
  blog: (h: string, id: string) => `${store(h)}/content/blogs/${id}`,
  comments: (h: string) => `${store(h)}/content/comments`,
  menus: (h: string) => `${store(h)}/content/menus`,
  menuNew: (h: string) => `${store(h)}/content/menus/new`,
  menu: (h: string, id: string) => `${store(h)}/content/menus/${id}`,

  // Sales channels
  /**
   * Where old links lead.
   *
   * At the storefront module's own contracted path rather than under
   * `content/`: the rules apply to every address on the storefront — a renamed
   * product, a collection that moved, a campaign URL from a printed card — and
   * only some of them are content.
   */
  redirects: (h: string) => `${store(h)}/redirects`,
  preferences: (h: string) => `${store(h)}/online_store/preferences`,
  themes: (h: string) => `${store(h)}/themes`,
  /** The words of an email the store sends. Beside the settings, as in the reference. */
  emailTemplate: (h: string, name: string) => `${store(h)}/email_templates/${encodeURIComponent(name)}/edit`,
  themeEditor: (h: string, id: string) => `${store(h)}/themes/${encodeURIComponent(id)}/editor`,
  /** AI-agent sales channel (PLAN/01 §5). */
  agentic: (h: string) => `${store(h)}/apps/agentic`,

  // Modules
  services: (h: string) => `${store(h)}/services`,
  service: (h: string, moduleId: string) => `${store(h)}/services/${moduleId}`,
  serviceSubscribe: (h: string, moduleId: string) => `${store(h)}/services/${moduleId}/subscribe`,

  /**
   * The generic bulk editor. One screen serves every entity, parameterised by the
   * editable field set, with an explicit return path.
   */
  bulkEdit: (h: string, entity: string, fields: readonly string[], returnTo: string) => {
    const params = new URLSearchParams({
      resource_name: entity,
      edit: fields.join(','),
      return_to: returnTo,
    });
    return `${store(h)}/bulk/${entity.toLowerCase()}?${params.toString()}`;
  },
} as const;

// ---------------------------------------------------------------------------
// Store settings — rendered as an overlay above the admin, with real URLs.
// ---------------------------------------------------------------------------

const settings = (handle: string) => `${store(handle)}/settings`;

/** The section list, in the order the settings rail renders them. */
export const SETTINGS_SECTIONS = [
  'general', 'plan', 'billing', 'payments', 'checkout', 'customer_accounts',
  'shipping', 'taxes', 'locations', 'markets', 'apps', 'sales_channels',
  'domains', 'customer_events', 'notifications', 'custom_data', 'languages',
  'privacy', 'policies',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** Sections whose address says something else than their name. */
const SETTINGS_ADDRESSES: Readonly<Record<string, string>> = {
  policies: 'legal',
  billing: 'organization-billing',
};

const settingsAddress = (section: string): string => SETTINGS_ADDRESSES[section] ?? section;

/** The section an address names: `legal` is `policies`. */
export const settingsSectionAt = (segment: string): string =>
  Object.entries(SETTINGS_ADDRESSES).find(([, address]) => address === segment)?.[0] ?? segment;

export const settingsPaths = {
  root: settings,
  section: (h: string, section: string) => `${settings(h)}/${settingsAddress(section)}`,

  general: (h: string) => `${settings(h)}/general`,
  storeContactDetails: (h: string) => `${settings(h)}/general/store-contact-details`,
  branding: (h: string) => `${settings(h)}/general/branding`,
  shopMetafields: (h: string) => `${settings(h)}/general/metafields`,
  activityLog: (h: string) => `${settings(h)}/general/audit`,

  plan: (h: string) => `${settings(h)}/plan`,
  selectPlan: (h: string) => `${settings(h)}/subscribe/select-plan`,
  billing: (h: string) => `${settings(h)}/organization-billing`,
  invoice: (h: string, id: string) => `${settings(h)}/organization-billing/invoice/${id}`,
  usage: (h: string) => `${settings(h)}/usage`,

  payments: (h: string) => `${settings(h)}/payments`,
  checkout: (h: string) => `${settings(h)}/checkout`,
  customerAccounts: (h: string) => `${settings(h)}/customer_accounts`,

  shipping: (h: string) => `${settings(h)}/shipping`,
  shippingProfile: (h: string, id: string) => `${settings(h)}/shipping/profiles/${id}`,
  taxes: (h: string) => `${settings(h)}/taxes`,
  locations: (h: string) => `${settings(h)}/locations`,
  markets: (h: string) => `${settings(h)}/markets`,

  apps: (h: string) => `${settings(h)}/apps`,
  app: (h: string, id: string) => `${settings(h)}/apps/${id}`,
  salesChannels: (h: string) => `${settings(h)}/sales_channels`,

  domains: (h: string) => `${settings(h)}/domains`,
  domain: (h: string, id: string) => `${settings(h)}/domains/${id}`,
  connectDomain: (h: string) => `${settings(h)}/domains/connect`,
  domainVerification: (h: string, id: string) => `${settings(h)}/domains/verifications/${id}`,

  customerEvents: (h: string) => `${settings(h)}/customer_events`,
  customPixel: (h: string, id: string) => `${settings(h)}/customer_events/pixels/custom/${id}`,

  notifications: (h: string) => `${settings(h)}/notifications`,
  customerNotifications: (h: string) => `${settings(h)}/notifications/customer`,
  staffNotifications: (h: string) => `${settings(h)}/notifications/staff`,

  /** Metafield & metaobject definitions — generic over entity (§12.1). */
  customData: (h: string) => `${settings(h)}/custom_data`,
  entityMetafields: (h: string, entity: string) =>
    `${settings(h)}/custom_data/${entity}/metafields`,
  createMetafieldDefinition: (h: string, entity: string) =>
    `${settings(h)}/custom_data/${entity}/metafields/create`,
  createMetaobjectDefinition: (h: string) => `${settings(h)}/custom_data/metaobjects/create`,
  metaobjectDefinition: (h: string, definition: { readonly id: string; readonly type: string }) =>
    // `create` is the screen for a new one, so a type of that name goes by its id.
    `${settings(h)}/custom_data/metaobjects/${encodeURIComponent(definition.type === 'create' ? definition.id : definition.type)}`,

  languages: (h: string) => `${settings(h)}/languages`,
  privacy: (h: string) => `${settings(h)}/privacy`,
  consentBanner: (h: string) => `${settings(h)}/privacy/consent-banner`,
  /** `dns` is "do not sell", as the reference spells it. */
  dataSharingOptOut: (h: string) => `${settings(h)}/privacy/dns`,
  policies: (h: string) => `${settings(h)}/legal`,
  /** `policy` is its handle without `-policy`, as `refund` or `terms-of-service`. */
  policy: (h: string, policy: string) => `${settings(h)}/legal/${policy}`,
  cancelReturnRules: (h: string, id: string) => `${settings(h)}/legal/cancel-return-rules/${id}`,

  users: (h: string) => `${settings(h)}/organization-account`,
  inviteUser: (h: string) => `${settings(h)}/organization-account/new`,
  user: (h: string, id: string) => `${settings(h)}/organization-account/${id}`,
  roles: (h: string) => `${settings(h)}/organization-account/roles`,
  security: (h: string) => `${settings(h)}/organization-account/security`,
  networkPolicies: (h: string) => `${settings(h)}/network-policies`,
  role: (h: string, id: string) => `${settings(h)}/organization-account/roles/${id}`,

  developer: (h: string) => `${settings(h)}/developer`,
  apiKeys: (h: string) => `${settings(h)}/developer/api-keys`,
  webhooks: (h: string) => `${settings(h)}/notifications/webhooks`,
  eventLog: (h: string) => `${settings(h)}/developer/events`,

  account: (h: string) => `${settings(h)}/account`,
  /** Org-scoped screens are mirrored into the store settings tree. */
  organizationDetails: (h: string) => `${settings(h)}/organization-details`,
  businessDetails: (h: string, id: string) => `${settings(h)}/organization-details/business-details/${id}`,
  organizationAccount: (h: string) => `${settings(h)}/organization-account`,
} as const;

// ---------------------------------------------------------------------------
// Developer dashboard — apps, dev stores, catalogs (decision D9).
// ---------------------------------------------------------------------------

const dev = (orgId: string) => `/dashboard/${orgId}`;

/**
 * The tabs the Dev Dashboard's stores list is divided into.
 *
 * Named here because three things must agree on the spelling: the URL a link
 * builds, the tab the screen selects from `store_type`, and the test that
 * proves the two match. A tab is a destination — it lives in the query string
 * so it can be linked to and reloaded into, not in component state.
 */
export const DEV_STORE_TABS = ['dev', 'client_transfer', 'collaborations'] as const;
export type DevStoreTab = (typeof DEV_STORE_TABS)[number];

export const developerPaths = {
  root: dev,
  /** Into the store itself, with the session scoped to it on the way. */
  storeLogin: (orgId: string, storeId: string) => `${dev(orgId)}/stores/${storeId}/login`,
  store: (orgId: string, storeId: string) => `${dev(orgId)}/stores/${storeId}`,
  /** Asking a client for a way into their store. */
  storeRequest: (orgId: string) => `${dev(orgId)}/stores/collaborations/new`,
  stores: (orgId: string, storeType?: DevStoreTab) =>
    storeType ? `${dev(orgId)}/stores?store_type=${storeType}` : `${dev(orgId)}/stores`,
  catalogs: (orgId: string) => `${dev(orgId)}/catalogs`,
  /**
   * Create and detail, following the platform's own resource convention:
   * list `/{resource}`, create `/{resource}/new`, detail `/{resource}/{id}`.
   * Declared beside the list rather than derived at a call site, so nothing
   * spells a catalog's URL twice.
   */
  catalogNew: (orgId: string) => `${dev(orgId)}/catalogs/new`,
  catalog: (orgId: string, id: string) => `${dev(orgId)}/catalogs/${id}`,
  apps: (orgId: string) => `${dev(orgId)}/apps`,
  appNew: (orgId: string) => `${dev(orgId)}/apps/new`,
  app: (orgId: string, appId: string) => `${dev(orgId)}/apps/${appId}`,
  appSettings: (orgId: string, appId: string) => `${dev(orgId)}/apps/${appId}/settings`,
  appVersions: (orgId: string, appId: string) => `${dev(orgId)}/apps/${appId}/versions`,
  appVersionNew: (orgId: string, appId: string) => `${dev(orgId)}/apps/${appId}/versions/new`,
  appVersion: (orgId: string, appId: string, versionId: string) =>
    `${dev(orgId)}/apps/${appId}/versions/${versionId}`,
  appDistribution: (orgId: string, appId: string) => `${dev(orgId)}/apps/${appId}/distribution`,
  appLogs: (orgId: string, appId: string) => `${dev(orgId)}/apps/${appId}/logs`,
  appApiHealth: (orgId: string, appId: string) =>
    `${dev(orgId)}/apps/${appId}/monitoring/api_health`,
  appWebhookMonitoring: (orgId: string, appId: string) =>
    `${dev(orgId)}/apps/${appId}/monitoring/webhooks`,
  appFunctionMonitoring: (orgId: string, appId: string) =>
    `${dev(orgId)}/apps/${appId}/monitoring/function`,
} as const;

/** App log event taxonomy, mirrored from the reference product's filter list. */
export const APP_LOG_TYPES = [
  'webhook', 'function', 'app-event', 'app-billing-event',
  'graphql-request', 'rest-request', 'ui-extension-error', 'assistant-event',
] as const;

export type AppLogType = (typeof APP_LOG_TYPES)[number];

// ---------------------------------------------------------------------------
// Partner dashboard.
// ---------------------------------------------------------------------------

/**
 * The partner surface, as this application actually serves it.
 *
 * This produced a bare `/{partnerId}` — the shape the reference uses because it
 * puts partners on their own HOST, where the organisation id is the whole path.
 * We are single-origin locally (ADR 0005 keeps the host split for later), so
 * that value named a route nothing serves, and the first link ever built from
 * it 404ed.
 *
 * `developerPaths` already models the local split the same way — `/dashboard/…`
 * rather than a `dev.` host — so these two now agree about what kind of URL
 * they describe. When the hosts arrive, both prefixes move together and every
 * consumer follows.
 */
const partner = (partnerId: string) => `/partners/${partnerId}`;

/**
 * The kinds of lead a partner can refer.
 *
 * A list rather than a union written inline at the one call site, because the
 * screen has to OFFER these — and a screen that hardcodes its own copy is the
 * screen that disagrees with the URL builder the day a fourth kind lands. A
 * later referrals module adds a kind here and the Sales surface picks it up
 * with no edit to the shell (§4.6).
 */
export const PARTNER_LEAD_KINDS = ['plus', 'pos', 'b2b'] as const;

export type PartnerLeadKind = (typeof PARTNER_LEAD_KINDS)[number];

export const partnerPaths = {
  root: partner,
  /**
   * App advertising. The reference's own path, kept so the row is where an
   * author expects it — the screen behind it says plainly that this platform
   * does not sell placements yet.
   */
  ads: (p: string) => `${partner(p)}/ads`,
  /**
   * What the top-bar search opens.
   *
   * A destination rather than a dropdown, so a result set can be linked to and
   * survives a reload — the same rule every list on the platform follows.
   */
  search: (p: string) => `${partner(p)}/search`,
  leads: (p: string) => `${partner(p)}/partner_leads`,
  leadNew: (p: string, kind: PartnerLeadKind) => `${partner(p)}/partner_leads/${kind}`,
  referralHistory: (p: string) => `${partner(p)}/referral_history`,
  notifications: (p: string) => `${partner(p)}/notifications`,
  /** One app from the side that sells it; the Dev Dashboard has the side that builds it. */
  appOverview: (p: string, appId: string) => `${partner(p)}/apps/${appId}/overview`,
  /** Sends on to the Dev Dashboard, where distribution is chosen. */
  appDistribution: (p: string, appId: string) => `${partner(p)}/apps/${appId}/distribution`,
  appHistory: (p: string, appId: string) => `${partner(p)}/apps/${appId}/history`,
  appNavigation: (p: string, appId: string) => `${partner(p)}/apps/${appId}/edit/embedded_app/navigation`,
  payouts: (p: string) => `${partner(p)}/payouts`,
  /**
   * The partner's own theme listings — what they offer for sale — not a store's
   * installed themes. `/store/{handle}/themes` is the other thing entirely, and
   * the two must never resolve to each other.
   */
  themes: (p: string) => `${partner(p)}/themes`,
  team: (p: string) => `${partner(p)}/team`,
  teamMember: (p: string, id: string) => `${partner(p)}/team/${id}`,
  settings: (p: string) => `${partner(p)}/settings`,
  apiClients: (p: string) => `${partner(p)}/settings/partner_api_clients`,
  apiClientNew: (p: string) => `${partner(p)}/settings/partner_api_clients/new`,
  apiClient: (p: string, id: string) => `${partner(p)}/settings/partner_api_clients/${id}`,
  /** Dated GraphQL explorer bound to one API client — dogfooding the schema (§26.5). */
  graphiql: (p: string, clientId: string, apiVersion: string) =>
    `${partner(p)}/settings/partner_api_clients/graphiql?partnerApiClient=${clientId}&apiVersion=${apiVersion}`,
} as const;

// ---------------------------------------------------------------------------
// API — dated versions; the tenant travels in the token, never in the path.
// ---------------------------------------------------------------------------

export const apiPaths = {
  resource: (version: string, module: string, resource: string) =>
    `/${version}/${module}/${resource}`,
  resourceItem: (version: string, module: string, resource: string, id: string) =>
    `/${version}/${module}/${resource}/${id}`,
  graphql: (version: string) => `/${version}/graphql`,
  token: (version: string) => `/${version}/auth/token`,
  refresh: (version: string) => `/${version}/auth/refresh`,
  webhook: (version: string, topic: string) => `/${version}/webhooks/${topic}`,
  /** Read-only reflection of the platform registry (§36.1). */
  reflection: (version: string, kind: 'modules' | 'entities' | 'settings' | 'capabilities' | 'runtime') =>
    `/${version}/platform/${kind}`,
} as const;

// ---------------------------------------------------------------------------
// Storefront — merchant-facing public output.
// ---------------------------------------------------------------------------

export const storefrontPaths = {
  home: () => '/',
  product: (handle: string) => `/products/${handle}`,
  collection: (handle: string) => `/collections/${handle}`,
  page: (handle: string) => `/pages/${handle}`,
  /**
   * A blog's index — the page its posts are listed on (**B55-005**).
   *
   * Beside `blogPost` because it is the same address one level up, and here
   * rather than in a screen because the admin shows a merchant where their blog
   * LIVES: a literal in a component is a storefront URL nobody can find when
   * the storefront's routing changes.
   */
  blog: (handle: string) => `/blogs/${handle}`,
  blogPost: (blog: string, post: string) => `/blogs/${blog}/${post}`,
  cart: () => '/cart',
  /** Localised storefront URLs use a subfolder prefix for SEO (§15.7). */
  localized: (locale: string, path: string) => `/${locale}${path}`,
} as const;
