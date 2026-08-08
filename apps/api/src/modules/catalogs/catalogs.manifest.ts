/**
 * Catalogs · catalogs.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's table, permissions and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 *
 * `catalogs`, not `catalog`. The singular module is a store's own product
 * records; this is what a partner PACKAGES for the merchants it works with. The
 * ids differ by one letter and the concepts do not overlap, which is worth
 * saying in both manifests.
 * Layer: manifest (declaration only; no logic).
 */

import { developerPaths, type ModuleManifest, type ResourceDefinition } from '@deservefirst/contracts';

/** The template a Dev Dashboard path is written against; the shell fills it in. */
const ORG = ':orgId';

const catalogResource: ResourceDefinition = {
  name: 'Catalog',
  entity: 'Catalog',
  pluralName: 'Catalogs',
  urlSegment: 'catalogs',
  fields: [
    { name: 'name', type: 'string', required: true, sortable: true, searchable: true },
    {
      name: 'handle',
      type: 'handle',
      required: true,
      description: 'Stable once created — everything that refers to this catalog uses it.',
    },
    { name: 'description', type: 'text', searchable: true },
    {
      name: 'status',
      type: 'enum',
      values: ['draft', 'published', 'archived'],
      required: true,
      filterable: true,
    },
  ],
  /**
   * The generic read surface is off for the same reason the files module turned
   * it off: this entity is ORGANISATION-scoped, and the generic reader resolves
   * a store from the request. It would either refuse every call or, worse,
   * answer with a tenant boundary that does not apply here.
   */
  api: { graphql: false, rest: false, visibility: 'public' },
  screens: ['list'],
  columns: [
    { field: 'name', label: 'Name', defaultVisible: true, position: 10 },
    { field: 'status', label: 'Status', defaultVisible: true, position: 20 },
    { field: 'handle', label: 'Handle', defaultVisible: false, position: 30 },
  ],
  permissions: { read: 'catalogs.read', write: 'catalogs.manage', delete: 'catalogs.manage' },
};

export const catalogsManifest: ModuleManifest = {
  id: 'catalogs',
  version: '0.1.0',
  label: 'Catalogs',
  description: 'What a partner offers: sets of products packaged for the merchants they work with.',

  entitlementKey: 'catalogs',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events'],

  entities: [
    {
      name: 'Catalog',
      tableName: 'catalogs',
      /**
       * The organisation, not a store. A catalog outlives any single client and
       * can be offered to several — scoping it to a store would mean one row
       * per client for the same offer, and no way to say they are the same one.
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
      translatableFields: ['name', 'description'],
    },
  ],

  resources: [catalogResource],

  routes: [
    { path: developerPaths.catalogs(ORG), screen: 'ListScreen', entity: 'Catalog', permission: 'catalogs.read' },
  ],

  navigation: [
    {
      /**
       * Claims the row the `developer` module drew while this was unbuilt,
       * rather than adding a second Catalogs beside it — the same merge-by-id
       * the files module uses to take over the store rail's placeholder.
       */
      id: 'catalogs',
      label: 'Catalogs',
      path: developerPaths.catalogs(ORG),
      surface: 'developer',
      section: 'primary',
      position: 30,
      permission: 'catalogs.read',
      icon: 'products',
    },
  ],

  permissions: [
    {
      key: 'catalogs.read',
      label: 'View catalogs',
      description: 'See the catalogs this organisation offers.',
      categories: ['partner'],
    },
    {
      key: 'catalogs.manage',
      label: 'Manage catalogs',
      description: 'Create, rename, publish and retire catalogs.',
      categories: ['partner'],
    },
  ],

  events: [
    {
      type: 'catalogs.catalog.created',
      version: 1,
      label: 'Catalog created',
      description: 'A partner created a catalog.',
      direction: 'emits',
    },
    {
      type: 'catalogs.catalog.published',
      version: 1,
      label: 'Catalog published',
      description: 'A catalog was offered to the merchants it was built for.',
      direction: 'emits',
    },
  ],
};

export default catalogsManifest;
