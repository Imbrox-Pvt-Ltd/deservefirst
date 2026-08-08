/**
 * Developer · developer.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's routes, permissions and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 * Layer: manifest (declaration only; no logic).
 */

import { developerPaths, type ModuleManifest } from '@deservefirst/contracts';

/**
 * The template every Dev Dashboard path is written against.
 *
 * Built from `developerPaths` rather than typed out, so this module cannot
 * spell a dashboard URL differently from the rest of the platform — which is
 * the failure `dev-dashboard-owns-stores` was written after.
 */
const ORG = ':orgId';

export const developerManifest: ModuleManifest = {
  id: 'developer',
  version: '0.1.0',
  label: 'Developer',
  description: 'What a builder does: the apps they build and the catalogs they publish.',

  entitlementKey: 'developer',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  capabilities: ['routes', 'navigation', 'permissions'],

  /**
   * Screens rather than entities: the records these open belong to the apps and
   * auth modules, and declaring an entity here would be this module claiming
   * a table it does not own.
   */
  routes: [
    { path: developerPaths.apps(ORG), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.app(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.appVersions(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.appApiHealth(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.appFunctionMonitoring(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.catalogs(ORG), screen: 'CustomScreen', permission: 'partner.read' },
  ],

  /**
   * `surface: 'developer'` is what keeps these out of the store admin and the
   * partner rail. The section id `primary` names a different rail in each
   * shell, and leaving that to be inferred is how an agency's build surfaces
   * ended up in a merchant's menu once already.
   */
  navigation: [
    {
      id: 'apps',
      label: 'Apps',
      path: developerPaths.apps(ORG),
      surface: 'developer',
      section: 'primary',
      position: 20,
      permission: 'partner.read',
      icon: 'apps',
    },
    {
      id: 'catalogs',
      label: 'Catalogs',
      path: developerPaths.catalogs(ORG),
      surface: 'developer',
      section: 'primary',
      position: 30,
      permission: 'partner.read',
      icon: 'products',
    },
  ],

  permissions: [
    {
      key: 'partner.read',
      label: 'View partner',
      description: 'See the partner account and its client stores.',
      categories: ['partner'],
    },
  ],
};

export default developerManifest;
