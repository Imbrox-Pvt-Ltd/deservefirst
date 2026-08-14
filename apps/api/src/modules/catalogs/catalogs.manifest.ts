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

/**
 * A line in a catalog.
 *
 * The partner's OWN description of what they offer — a title, a code, a price —
 * rather than a pointer at a merchant's product. That distinction is forced by
 * the boundary rather than chosen: `products` are store-scoped and belong to
 * the merchant, so an organisation-scoped catalog cannot reference them without
 * reaching across a tenant line the platform refuses to cross. A merchant
 * adopting a catalog turns these into their own products, which is an import
 * and a bigger flow than a membership table.
 */
const catalogItemResource: ResourceDefinition = {
  name: 'CatalogItem',
  entity: 'CatalogItem',
  pluralName: 'CatalogItems',
  urlSegment: 'catalog-items',
  fields: [
    { name: 'catalogId', type: 'reference', references: 'Catalog', required: true, indexed: true, filterable: true },
    { name: 'title', type: 'string', required: true, sortable: true, searchable: true },
    { name: 'sku', type: 'string', searchable: true, description: 'The partner’s own code for this line.' },
    { name: 'priceAmount', type: 'string', description: 'Decimal string — JSON has no exact decimal type.' },
    { name: 'priceCurrency', type: 'string' },
    { name: 'note', type: 'text' },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  // Off for the same reason as the catalog above: organisation-scoped, and the
  // generic reader resolves a store.
  api: { graphql: false, rest: false, visibility: 'public' },
  /**
   * No screen of its own.
   *
   * Lines are read and edited on the catalog they belong to — a standalone list
   * of every line across every catalog is not a question anybody asks, and
   * declaring a screen nothing routes to is what `route-coherence` refuses.
   */
  screens: [],
  permissions: { read: 'catalogs.read', write: 'catalogs.manage', delete: 'catalogs.manage' },
};

/**
 * One acceptance of an offer, kept on the partner's side.
 *
 * No screens and no generic API: the partner reads these through their own
 * catalog detail, and the generic reader resolves a store this organisation
 * -scoped row does not have.
 */
const catalogAdoptionResource: ResourceDefinition = {
  name: 'CatalogAdoption',
  entity: 'CatalogAdoption',
  pluralName: 'CatalogAdoptions',
  urlSegment: 'catalog-adoptions',
  fields: [
    { name: 'catalogId', type: 'reference', references: 'Catalog', required: true, indexed: true, filterable: true },
    /**
     * WHICH buyer. A plain id rather than a reference, because the store lives
     * in a different scope entirely and a foreign key across that boundary is
     * exactly the coupling the organisation/store split exists to prevent.
     */
    { name: 'storeId', type: 'string', required: true, indexed: true, filterable: true },
    /** Their name as it was on the day, so a later rename does not rewrite history. */
    { name: 'storeName', type: 'string' },
    { name: 'createdCount', type: 'integer' },
    { name: 'skippedCount', type: 'integer' },
    /** Arrived without a price because the quote was in another currency. */
    { name: 'repricedCount', type: 'integer' },
    { name: 'createdAt', type: 'datetime', sortable: true, filterable: true },
  ],
  api: { graphql: false, rest: false, visibility: 'public' },
  screens: [],
  permissions: { read: 'catalogs.read', write: 'catalogs.manage', delete: 'catalogs.manage' },
};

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
    {
      /**
       * A merchant took this catalog into their store, on this day.
       *
       * The gap this closes: adoption created products and recorded WHERE they
       * came from only as a sentence in each product's description. So a
       * partner could publish a catalog to a dozen clients and have no way to
       * answer "who has taken it" — the question the whole feature exists to
       * make answerable.
       *
       * Organisation-scoped, because it is the PARTNER's record of their own
       * offer being accepted. The merchant already has the products; this is
       * the other half of the same event, and putting it in the merchant's
       * store would leave the partner unable to read it at all.
       *
       * Counts are stored rather than derived. A derived count would change
       * when a merchant later deletes an imported product, which would quietly
       * rewrite what happened on the day.
       */
      name: 'CatalogAdoption',
      tableName: 'catalog_adoptions',
      scope: 'organization',
      toolkit: {
        softDelete: false,
        metafields: false,
        metaobjects: false,
        tags: false,
        savedViews: false,
        importExport: false,
        seo: false,
        timeline: false,
      },
    },
    {
      name: 'CatalogItem',
      tableName: 'catalog_items',
      // Same scope as its catalog: an item without its catalog is meaningless,
      // and a store-scoped item would put a partner's offer inside one client.
      scope: 'organization',
      toolkit: {
        softDelete: true,
        metafields: false,
        metaobjects: false,
        tags: false,
        savedViews: false,
        importExport: false,
        seo: false,
        timeline: false,
      },
    },
  ],

  resources: [catalogResource, catalogItemResource, catalogAdoptionResource],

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
      labelKey: 'nav.developer.catalogs',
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
