/**
 * Distribution · distribution.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's routes, permissions and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 * Layer: manifest (declaration only; no logic).
 */

import { partnerPaths, type ModuleManifest } from '@deservefirst/contracts';

/**
 * The template every partner path is written against.
 *
 * A manifest is authored once and rendered for every organisation, so the id is
 * a placeholder the shell substitutes — the same way store manifests write
 * `:handle`. Built from `partnerPaths` rather than typed out, so this module
 * cannot spell a partner URL differently from the rest of the platform.
 */
const PARTNER = ':partnerId';

export const distributionManifest: ModuleManifest = {
  id: 'distribution',
  version: '0.1.0',
  label: 'Distribution',
  description:
    'What a partner sells: referrals they put forward, themes they list, and what they are paid.',

  entitlementKey: 'distribution',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  capabilities: ['routes', 'navigation', 'permissions'],

  /**
   * Screens rather than entities.
   *
   * Nothing here is a generated list over a table yet, because no table exists
   * — declaring `ListScreen` over an entity this module does not have would be
   * a manifest describing a product that is not installed.
   */
  routes: [
    { path: partnerPaths.leads(PARTNER), screen: 'CustomScreen', permission: 'referrals.read' },
    { path: partnerPaths.themes(PARTNER), screen: 'CustomScreen', permission: 'partner.read' },
    { path: partnerPaths.payouts(PARTNER), screen: 'CustomScreen', permission: 'finance.read' },
  ],

  /**
   * The partner rail, contributed rather than hardcoded into the shell.
   *
   * `surface: 'partner'` is what keeps these out of the store admin: the
   * section id `primary` names a different rail in each shell, and leaving that
   * to be inferred is how an agency's payouts would appear in a merchant's
   * menu. Positions leave room at the front for the platform skeleton
   * (Overview, Stores) and between entries for modules that land later.
   */
  navigation: [
    {
      id: 'sales',
      label: 'Sales',
      labelKey: 'nav.partner.sales',
      path: partnerPaths.leads(PARTNER),
      surface: 'partner',
      section: 'primary',
      position: 30,
      permission: 'referrals.read',
      icon: 'sales',
    },
    {
      // Sales is where the work is; leads are the one kind of record it has.
      id: 'leads',
      label: 'Leads',
      labelKey: 'nav.partner.leads',
      path: partnerPaths.leads(PARTNER),
      surface: 'partner',
      parentId: 'sales',
      section: 'primary',
      position: 10,
      permission: 'referrals.read',
    },
    {
      id: 'themes',
      label: 'Themes',
      labelKey: 'nav.partner.themes',
      path: partnerPaths.themes(PARTNER),
      surface: 'partner',
      section: 'primary',
      position: 50,
      permission: 'partner.read',
      icon: 'themes',
    },
    {
      id: 'payouts',
      label: 'Payouts',
      labelKey: 'nav.partner.payouts',
      path: partnerPaths.payouts(PARTNER),
      surface: 'partner',
      // Getting paid is something the ORGANISATION does: under it, not beside Sales.
      parentId: 'organization',
      section: 'admin',
      position: 20,
      permission: 'finance.read',
      icon: 'finance',
    },
  ],

  /**
   * `referrals.*` and `finance.read` already exist in the partner permission
   * catalogue, and this is the module that provides what they govern — so they
   * are declared here rather than invented as a parallel `distribution.*` set
   * that would mean the same thing under a different name.
   */
  permissions: [
    {
      key: 'referrals.read',
      label: 'View referrals',
      description: 'See referral activity and status.',
      categories: ['partner'],
    },
    {
      key: 'referrals.manage',
      label: 'Manage referrals',
      description: 'Submit and manage referrals and leads.',
      categories: ['partner'],
    },
    {
      key: 'finance.read',
      label: 'View financials',
      description: 'See payouts, balances and financial reports.',
      categories: ['partner'],
    },
    {
      key: 'partner.read',
      label: 'View partner',
      description: 'See the partner account and its client stores.',
      categories: ['partner'],
    },

    /**
     * Listing a theme, for the same reason (**B82-008**).
     *
     * "Themes they list" is half of what this module is for, and the Themes
     * screen above is the one a partner does it from — so the two permissions
     * that govern it are declared here rather than by the storefront module,
     * which owns a MERCHANT's themes on their own store and is a different
     * question entirely.
     *
     * `partner` ONLY, where the auth catalogue says `['partner',
     * 'organization']`. That second category is the one deviation in this
     * batch, and it is deliberate: `isStoreGrantable` reads `organization` as
     * a tenant category, so declaring it here would put "submit a theme to the
     * theme store" into every new store's administrator role. The catalogue's
     * `organization` meant the PARTNER's own organisation, from before
     * categories became the authority on who may hold a permission — and this
     * module's own test says it plainly: nothing here is grantable to a store.
     */
    {
      key: 'themes.submit',
      label: 'Submit a theme for review',
      description: 'Send a theme to the platform to be reviewed before it can be listed for merchants to find.',
      categories: ['partner'],
    },
    {
      key: 'themes.listing.manage',
      label: 'Manage a theme’s public listing',
      description: 'Write the name, description, screenshots and pricing a merchant reads before deciding to buy.',
      categories: ['partner'],
    },
  ],
};

export default distributionManifest;
