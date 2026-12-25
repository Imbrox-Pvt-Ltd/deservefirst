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
   *
   * Catalogs left this manifest in Batch 09. It was here while the product did
   * not exist, so the rail had a row and the URL had an honest page; now the
   * `catalogs` module owns both, which is what "install a module and it appears"
   * is supposed to mean.
   */
  routes: [
    { path: developerPaths.apps(ORG), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.app(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.appVersions(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.appApiHealth(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
    { path: developerPaths.appFunctionMonitoring(ORG, ':appId'), screen: 'CustomScreen', permission: 'partner.read' },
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
      labelKey: 'nav.developer.apps',
      path: developerPaths.apps(ORG),
      surface: 'developer',
      section: 'primary',
      position: 10,
      permission: 'partner.read',
      icon: 'apps',
    },
    {
      // The partner's row for the same apps. Declared here and not in the
      // partner skeleton, so it goes with the module that provides them.
      id: 'apps',
      label: 'App distribution',
      labelKey: 'nav.partner.apps',
      // Straight to the Dev Dashboard, where the list is; the partner's own
      // address for it only redirects there.
      path: developerPaths.apps(':orgId'),
      surface: 'partner',
      section: 'primary',
      position: 40,
      permission: 'partner.read',
      icon: 'apps',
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
