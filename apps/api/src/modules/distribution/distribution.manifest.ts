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
      // Getting paid is something the ORGANISATION does, which is the group the
      // reference puts it in — beside Team and Settings, not beside Sales.
      section: 'admin',
      position: 10,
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
  ],
};

export default distributionManifest;
