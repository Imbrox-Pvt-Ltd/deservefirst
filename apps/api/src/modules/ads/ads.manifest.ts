/**
 * Ads · ads.manifest.ts
 * What a partner asks for when they want one of their apps promoted.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 *
 * The shape of this module is decided by one fact: **this platform does not
 * sell placements yet**. There is no ad marketplace, no auction, no billing and
 * no merchant-facing directory for a promoted app to appear in. Batch 13 wrote
 * that down and shipped an honest empty page rather than a dashboard of
 * invented impressions, and that was right.
 *
 * So a campaign here is a REQUEST, not a purchase. A partner names the app, the
 * placement they want and the dates they want it, and submits; a platform
 * operator accepts or declines with a reason; the partner sees the answer. Two
 * real actors, a real decision, and a row that means what it says.
 *
 * What is deliberately absent: money and metrics. No budget field, because
 * nothing charges one and a number a merchant types into a box that bills
 * nobody is a promise the platform cannot keep. No impressions or spend,
 * because there is no delivery — the detail screen says so in words rather than
 * drawing a chart of zeroes, which reads as "no traffic yet" instead of
 * "nothing is running".
 * Layer: manifest (declaration only; no logic).
 */

import { partnerPaths, type ModuleManifest, type ResourceDefinition } from '@deservefirst/contracts';

/** The template a partner path is written against; the shell fills it in. */
const PARTNER = ':partnerId';

/**
 * Where a promotion could appear.
 *
 * A CLOSED set, and short on purpose: each value is a surface this platform
 * either has or has committed to, so a partner cannot request a placement
 * nobody could ever honour. It grows when a surface does, not before.
 */
const campaignResource: ResourceDefinition = {
  name: 'AdCampaign',
  entity: 'AdCampaign',
  pluralName: 'AdCampaigns',
  urlSegment: 'ad-campaigns',
  fields: [
    { name: 'name', type: 'string', required: true, sortable: true, searchable: true },
    {
      name: 'appId',
      type: 'reference',
      references: 'App',
      required: true,
      indexed: true,
      filterable: true,
      description: 'The app being promoted. A partner may only name one of their own.',
    },
    {
      name: 'placement',
      type: 'enum',
      values: ['app-directory', 'app-detail-related', 'partner-newsletter'],
      required: true,
      filterable: true,
    },
    {
      name: 'status',
      type: 'enum',
      values: ['draft', 'submitted', 'accepted', 'declined', 'withdrawn'],
      required: true,
      filterable: true,
      sortable: true,
    },
    { name: 'startsOn', type: 'datetime', filterable: true, sortable: true },
    { name: 'endsOn', type: 'datetime', filterable: true, sortable: true },
    { name: 'note', type: 'text', description: 'What the partner wants to say about the request.' },
    /**
     * The operator's answer, kept beside the decision.
     *
     * A decline with no reason is a dead end for the person who has to act on
     * it — they cannot tell whether to change the dates, the app, or give up.
     */
    { name: 'decisionReason', type: 'text' },
    { name: 'decidedAt', type: 'datetime', sortable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  /**
   * Off, like the catalogs module's own resources and for the same reason: the
   * generic REST reader resolves a STORE, and this is organisation-scoped.
   */
  api: { graphql: false, rest: false, visibility: 'public' },
  screens: ['list'],
  columns: [
    { field: 'name', label: 'Campaign', defaultVisible: true, position: 0 },
    { field: 'placement', label: 'Placement', defaultVisible: true, position: 1 },
    { field: 'status', label: 'Status', defaultVisible: true, position: 2 },
    { field: 'startsOn', label: 'Starts', defaultVisible: true, position: 3 },
  ],
  permissions: { read: 'ads.read', write: 'ads.manage', delete: 'ads.manage' },
};

export const adsManifest: ModuleManifest = {
  id: 'ads',
  version: '0.1.0',
  label: 'App ads',
  description: 'Requests from partners to promote their apps, and the platform’s answer.',

  entitlementKey: 'ads',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
    // The app being promoted has to exist, and has to be the partner's own.
    { module: 'apps', type: 'required' },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events'],

  entities: [
    {
      name: 'AdCampaign',
      tableName: 'ad_campaigns',
      /**
       * The organisation, like a catalog. A campaign belongs to the partner who
       * publishes the app, not to any merchant's store — and nothing here is
       * ever read in a store's context.
       */
      scope: 'organization',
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

  resources: [campaignResource],

  routes: [
    { path: partnerPaths.ads(PARTNER), screen: 'ListScreen', entity: 'AdCampaign', permission: 'ads.read' },
  ],

  navigation: [
    {
      /**
       * The row Batch 13 deliberately did NOT draw.
       *
       * Four pinned tests then recorded that the partner rail lists only what
       * core auth serves, so an App ads row would have been a link to a page
       * with nothing behind it. A module declaring it is the pattern those
       * tests were protecting — the same way catalogs claims its own row.
       */
      id: 'ads',
      label: 'App ads',
      labelKey: 'nav.partner.appAds',
      path: partnerPaths.ads(PARTNER),
      surface: 'partner',
      parentId: 'apps',
      section: 'primary',
      position: 40,
      permission: 'ads.read',
      icon: 'growth',
    },
  ],

  permissions: [
    {
      key: 'ads.read',
      label: 'View app ads',
      description: 'See campaign requests and their answers.',
      categories: ['partner'],
    },
    {
      key: 'ads.manage',
      label: 'Manage app ads',
      description: 'Create, submit and withdraw campaign requests.',
      categories: ['partner'],
    },
    {
      /**
       * The other side of the decision, and an OPERATOR's rather than a
       * partner's. A partner who could accept their own request would be a
       * marketplace with no gatekeeper.
       */
      key: 'ads.decide',
      label: 'Decide app ad requests',
      description: 'Accept or decline a partner’s campaign request.',
      categories: ['platform'],
    },
  ],

  events: [
    {
      type: 'ads.campaign.submitted',
      version: 1,
      label: 'Campaign submitted',
      description: 'A partner asked for a placement.',
      direction: 'emits',
    },
    {
      type: 'ads.campaign.decided',
      version: 1,
      label: 'Campaign decided',
      description: 'An operator accepted or declined a request.',
      direction: 'emits',
    },
  ],
};
