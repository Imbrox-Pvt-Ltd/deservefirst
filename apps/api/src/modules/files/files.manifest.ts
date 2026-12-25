/**
 * Files · files.manifest.ts
 * The module manifest — the single declaration from which the platform composes
 * this module's table, routes, API, permissions and navigation.
 * If it is not declared here, the platform does not load it (§31.2, §14.1).
 * Layer: manifest (declaration only; no logic).
 */

import { storePaths, type ModuleManifest, type ResourceDefinition } from '@deservefirst/contracts';

/** The template a store path is written against; the shell fills in the handle. */
const STORE = ':handle';

/**
 * The library's one entity.
 *
 * `storageKey` is on the resource rather than hidden on the entity because an
 * operator debugging a missing image needs to see where the bytes were meant to
 * be. It is read-only everywhere — the bytes are immutable once uploaded, and a
 * field a merchant could edit would let them point a row at somebody else's
 * object.
 */
const fileResource: ResourceDefinition = {
  name: 'File',
  entity: 'File',
  pluralName: 'Files',
  urlSegment: 'files',
  fields: [
    { name: 'name', type: 'string', required: true, sortable: true, searchable: true },
    {
      name: 'alt',
      type: 'string',
      searchable: true,
      description: 'What the file shows, for screen readers and for search.',
    },
    { name: 'mimeType', type: 'string', required: true, filterable: true },
    { name: 'sizeBytes', type: 'integer', required: true, sortable: true },
    {
      name: 'storageKey',
      type: 'string',
      required: true,
      visibility: 'internal',
      description: 'Where the bytes live inside this store. Never merchant-editable.',
    },
    { name: 'width', type: 'integer' },
    { name: 'height', type: 'integer' },
    {
      name: 'contentVersion',
      type: 'string',
      visibility: 'internal',
      description: 'Names the current bytes, so an address can be cached until they change.',
    },
    {
      name: 'cleaned',
      type: 'integer',
      visibility: 'internal',
      description:
        'Whether what a camera writes beside a picture was taken out: 1 when it was, 2 when part of the file could not be read, empty or below zero (tries) when not yet.',
    },
    { name: 'focalX', type: 'integer', description: 'What a crop keeps in view, in percent from the left.' },
    { name: 'focalY', type: 'integer', description: 'What a crop keeps in view, in percent from the top.' },
    { name: 'folderId', type: 'reference', references: 'FileFolder', description: 'The folder it lies in; empty at the top.' },
    {
      name: 'status',
      type: 'enum',
      values: ['ready', 'archived'],
      required: true,
      filterable: true,
    },
  ],
  /**
   * The generic read surface is deliberately off.
   *
   * Every REST-exposed resource gets list and get from its declaration alone,
   * and for most entities that is exactly right. A file is the exception: a row
   * without its URL is unusable — the admin cannot draw a thumbnail and a page
   * cannot embed it — and the URL is not a column. It is built by whichever
   * storage provider this install runs, from configuration no client should
   * ever see (R2). So the module's own controller owns the read surface and
   * returns the row WITH its URL, and the two do not both answer on the same
   * path. The declaration still earns its place: the table, its columns and the
   * admin screen all come from here.
   */
  api: { graphql: false, rest: false, visibility: 'public' },
  screens: ['list'],
  columns: [
    { field: 'name', label: 'Name', defaultVisible: true, position: 10 },
    { field: 'mimeType', label: 'Type', defaultVisible: true, position: 20 },
    { field: 'sizeBytes', label: 'Size', defaultVisible: true, position: 30 },
    { field: 'status', label: 'Status', defaultVisible: false, position: 40 },
  ],
  permissions: { read: 'files.read', write: 'files.write', delete: 'files.write' },
};

export const filesManifest: ModuleManifest = {
  id: 'files',
  version: '0.1.0',
  initialRelease: 'public',
  label: 'Files',
  description: 'The media library: what a merchant has uploaded, and where it is stored.',

  entitlementKey: 'files',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events', 'jobs', 'dashboards'],

  entities: [
    {
      name: 'File',
      tableName: 'files',
      /**
       * Soft delete is the point rather than a default: a deleted file's row is
       * what lets the library still explain a missing image later. Metafields
       * and tags are off — a media library organises by name and by use, and
       * turning them on would ship four satellite tables nothing reads.
       */
      toolkit: {
        softDelete: true,
        metafields: false,
        metaobjects: false,
        tags: false,
        savedViews: false,
        importExport: false,
        seo: false,
      },
      translatableFields: ['alt'],
      indexes: [{ name: 'folder', fields: ['folderId'] }],
    },
    {
      /**
       * Where people put their files. No part of a file's address.
       * `handle` is a hash of the parent and the name, so the base entity's
       * unique index allows one name once in one place.
       */
      name: 'FileFolder',
      tableName: 'file_folders',
      toolkit: {
        softDelete: false,
        metafields: false,
        metaobjects: false,
        tags: false,
        timeline: false,
        savedViews: false,
        importExport: false,
        seo: false,
      },
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'parentId', type: 'reference', references: 'FileFolder' },
      ],
    },
  ],

  resources: [fileResource],

  routes: [
    /**
     * `ListScreen` rather than `CustomScreen`: this path lists files, and the
     * fact that it draws them as a grid of thumbnails instead of a table is a
     * rendering decision, not a different kind of screen. Declaring it as
     * custom hid the entity's list from `route-coherence`, which then had no
     * way to notice a resource nothing could open.
     */
    { path: storePaths.files(STORE), screen: 'ListScreen', entity: 'File', permission: 'files.read' },
  ],

  navigation: [
    {
      /**
       * `files` claims the placeholder the core rail already draws under
       * Content, rather than adding a second entry beside it — that is what
       * merging by id is for, and it is how installing this module turns a
       * "not in this install" row into a real destination.
       */
      id: 'files',
      label: 'Files',
      labelKey: 'nav.store.files',
      path: storePaths.files(STORE),
      section: 'primary',
      parentId: 'content',
      position: 20,
      permission: 'files.read',
    },
  ],

  jobs: [
    {
      key: 'files.remove-left-behind',
      label: 'Remove deleted files that storage kept',
      schedule: '*/10 * * * *',
      tenantScoped: true,
      maxAttempts: 10,
    },
    {
      key: 'files.clean-stored',
      label: 'Take positions and camera details out of files uploaded earlier',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 10,
    },
  ],

  dashboards: [
    {
      id: 'files.upload',
      label: 'Upload files',
      slot: 'home',
      permission: 'files.write',
      alsoNeeds: ['files.read'],
      size: 'small',
      kind: 'action',
      icon: 'upload',
      href: storePaths.files(':handle'),
      position: 30,
    },
  ],

  permissions: [
    {
      key: 'files.read',
      label: 'View files',
      description: 'See the media library.',
      categories: ['store'],
    },
    {
      key: 'files.write',
      label: 'Manage files',
      description: 'Upload, describe, archive and delete files.',
      categories: ['store'],
    },
  ],

  events: [
    {
      type: 'files.file.replaced',
      version: 1,
      label: 'File replaced',
      description: 'New bytes were stored under an existing file.',
      direction: 'emits',
    },
    {
      type: 'files.file.uploaded',
      version: 1,
      label: 'File uploaded',
      description: 'A file was added to the media library.',
      direction: 'emits',
    },
    {
      type: 'files.file.deleted',
      version: 1,
      label: 'File deleted',
      description: 'A file was deleted and its bytes removed.',
      direction: 'emits',
    },
  ],
};

export default filesManifest;
