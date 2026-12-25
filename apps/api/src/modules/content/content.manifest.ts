/**
 * Content · content.manifest.ts
 * Pages and metaobjects. The first module where SEO genuinely applies — a page
 * IS the destination, where a product is usually reached through a collection.
 *
 * Metaobject definitions are the interesting part: a merchant inventing a
 * content type never triggers a migration, because the definition and its
 * entries are data (§17.4). That is what lets millions of tenants have their own
 * structure on shared tables.
 * Layer: manifest (declaration only; no logic).
 */

import { CONTENT_KINDS, type ContentImportState, type ModuleManifest } from '@deservefirst/contracts';

import {
  metaobjectDefinitionResource,
  metaobjectEntryResource,
  metaobjectEntryRevisionResource,
  pageResource,
  pageRevisionResource,
  policyResource,
  menuResource,
  blogResource,
  blogPostResource,
  blogPostRevisionResource,
  earlierHandleResource,
  blogCommentResource,
} from './contracts';

/** A table with no page, list or history of its own. */
const NO_TOOLKIT = {
  metafields: false,
  tags: false,
  timeline: false,
  savedViews: false,
  seo: false,
  importExport: false,
} as const;

const IMPORT_STATES: readonly ContentImportState[] = [
  'preview', 'queued', 'running', 'done', 'failed', 'cancelled', 'undoing', 'undone',
];

export const contentManifest: ModuleManifest = {
  id: 'content',
  version: '0.1.0',
  initialRelease: 'public',
  label: 'Content',
  description: 'Pages and merchant-defined content types.',

  entitlementKey: 'content',
  dependsOn: [
    { module: 'core', type: 'required' },
    { module: 'auth', type: 'required' },
    // A post's image and the picker that chooses it are both the file library.
    { module: 'files', type: 'required' },
  ],

  /**
   * Publishing pages whose moment has come.
   *
   * Every minute, because the smallest unit a merchant can choose is a minute
   * and a page promised for 09:00 should not appear at 09:15. The job is
   * tenant-scoped: it walks the stores that actually have something due rather
   * than every store on the platform.
   */
  jobs: [
    {
      key: 'content.publish-scheduled',
      label: 'Publish scheduled pages',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 3,
    },
    {
      /**
       * A scheduled post needs no publishing — its date decides — but a cached
       * blog page does not know that its hour has passed. This says so.
       */
      key: 'content.announce-scheduled-posts',
      label: 'Announce scheduled blog posts',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 3,
    },
    {
      key: 'content.announce-scheduled-entries',
      label: 'Announce scheduled entries',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 3,
    },
    {
      /** A renamed type may have thousands of entries, each with an old address to keep. */
      key: 'content.move-addresses',
      label: 'Redirect the pages of a renamed content type',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 3,
    },
    {
      /** An import goes on after its request. One whose process ended is taken up from its last row. */
      key: 'content.finish-imports',
      label: 'Finish imports that were interrupted',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 3,
    },
    {
      /** What lists know of the fields, for records from before a field was one to filter by. */
      key: 'content.index-build',
      label: 'Build content lists',
      schedule: '* * * * *',
      tenantScoped: true,
      maxAttempts: 3,
    },
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events', 'search', 'dashboards', 'seo', 'jobs'],

  entities: [
    {
      name: 'Page',
      tableName: 'pages',
      // The admin's list opens on what was changed last.
      indexes: [{ name: 'scope_updated', fields: ['updatedAt', 'id'] }],
      // The one entity so far that genuinely needs SEO.
      toolkit: { seo: true },
      translatableFields: ['title', 'body', 'handle'],
    },
    {
      /**
       * Content versions. No toolkit surface at all: a revision is not tagged,
       * not searched, not given SEO and never edited — it is written once and
       * read back.
       */
      name: 'PageRevision',
      tableName: 'page_revisions',
      toolkit: {
        metafields: false,
        tags: false,
        savedViews: false,
        seo: false,
        importExport: false,
        timeline: false,
      },
    },
    {
      name: 'Policy',
      tableName: 'policies',
      // A policy is a page a shopper lands on, so it gets the same SEO surface.
      toolkit: { seo: true },
      /**
       * No `handle` — the one entity whose address does not translate
       * (**B63-004**, decided in Batch 64).
       *
       * A policy is addressed by KIND, from a vocabulary this platform owns,
       * so there is no merchant text to translate and nothing for the panel to
       * offer. Declaring it here would provision space for a field nothing can
       * ever write and would put it back on the panel, which is the state
       * Batches 57–63 had to keep filtering out.
       */
      translatableFields: ['title', 'body'],
    },
    {
      name: 'Menu',
      tableName: 'menus',
      // No SEO: a menu is navigation, not a page anybody lands on.
      toolkit: { metafields: false, seo: false, importExport: false },
      // And the label of every item, each under its own id.
      translatableFields: ['title'],
    },
    {
      name: 'Blog',
      tableName: 'blogs',
      toolkit: { seo: true },
      translatableFields: ['title', 'handle'],
    },
    {
      name: 'BlogPost',
      tableName: 'blog_posts',
      // The admin's list opens on what was changed last.
      indexes: [{ name: 'scope_updated', fields: ['updatedAt', 'id'] }],
      toolkit: { seo: true },
      translatableFields: ['title', 'body', 'excerpt', 'handle'],
    },
    {
      /** Names given up by a rename. Written by the services and read by themes. */
      name: 'EarlierHandle',
      tableName: 'earlier_handles',
      indexes: [
        // Not the scope: with it the key is longer than MySQL takes.
        { name: 'was', fields: ['kind', 'was'] },
        { name: 'subject', fields: ['kind', 'subjectId'] },
      ],
      toolkit: {
        metafields: false,
        tags: false,
        savedViews: false,
        seo: false,
        importExport: false,
        timeline: false,
      },
    },
    {
      /** A post's saved versions. No toolkit, for the reason a page's have none. */
      name: 'BlogPostRevision',
      tableName: 'blog_post_revisions',
      // A post opens on its newest versions.
      indexes: [{ name: 'post', fields: ['postId', 'postVersion'] }],
      toolkit: {
        metafields: false,
        tags: false,
        savedViews: false,
        seo: false,
        importExport: false,
        timeline: false,
      },
    },
    {
      // The timeline is the audit trail: who approved, marked or deleted it.
      name: 'BlogComment',
      tableName: 'blog_comments',
      // A post's own, a blog's queue, and the spam check's two lookups.
      indexes: [
        { name: 'post', fields: ['postId', 'status', 'createdAt'] },
        { name: 'blog', fields: ['blogId', 'status'] },
        { name: 'text', fields: ['bodyHash', 'createdAt'] },
        { name: 'sender', fields: ['ipHash', 'createdAt'] },
      ],
      toolkit: { metafields: false, tags: false, savedViews: false, seo: false, importExport: false },
    },
    {
      name: 'MetaobjectDefinition',
      tableName: 'metaobject_definitions',
      // SEO is for the page that lists a type's entries.
      toolkit: { metafields: false, tags: false, savedViews: false, seo: true, importExport: false },
      // Two types cannot answer one address. A type without one has none here.
      indexes: [{ name: 'address', fields: ['address'], unique: true }],
      // And the names of its fields, one by one.
      translatableFields: ['name', 'listTitle'],
    },
    {
      name: 'MetaobjectEntry',
      tableName: 'metaobject_entries',
      toolkit: { metafields: false, seo: true },
      handleWithin: 'definitionId',
      indexes: [
        // What readers see of a type, newest first, and the same type by name.
        { name: 'shown', fields: ['definitionId', 'status', 'publishedAt', 'id'] },
        { name: 'named', fields: ['definitionId', 'displayName', 'id'] },
        // The admin's list opens on what was changed last.
        { name: 'changed', fields: ['definitionId', 'updatedAt', 'id'] },
        // Scheduled entries whose moment has come.
        { name: 'due', fields: ['status', 'announcedAt', 'publishedAt'] },
      ],
      /**
       * Not the whole list. An entry's fields are the merchant's, and each is
       * translated in the same table, under `entryTranslationKey`.
       */
      translatableFields: ['handle'],
    },
    {
      name: 'MetaobjectEntryRevision',
      tableName: 'metaobject_entry_revisions',
      indexes: [{ name: 'entry', fields: ['entryId', 'entryVersion'] }],
      toolkit: NO_TOOLKIT,
    },
    {
      /**
       * What posts, pages, blogs and entries hold in fields a list may be
       * filtered or sorted by: one row a value. The values themselves are in
       * the records; this is rebuilt from them.
       */
      name: 'ContentFieldValue',
      tableName: 'content_field_values',
      derived: true,
      toolkit: { ...NO_TOOLKIT, softDelete: false },
      fields: [
        { name: 'ownerKind', type: 'enum', values: CONTENT_KINDS, required: true },
        { name: 'ownerId', type: 'reference', required: true },
        { name: 'fieldKey', type: 'string', required: true },
        { name: 'position', type: 'integer', required: true },
        { name: 'textValue', type: 'string' },
        { name: 'numberValue', type: 'wide_decimal' },
        { name: 'dateValue', type: 'datetime' },
        /** Set only for a field whose values must differ, so the database settles who was first. */
        { name: 'uniqueValue', type: 'string' },
      ],
      indexes: [
        { name: 'text', fields: ['fieldKey', 'textValue', 'ownerId'] },
        { name: 'number', fields: ['fieldKey', 'numberValue', 'ownerId'] },
        { name: 'date', fields: ['fieldKey', 'dateValue', 'ownerId'] },
        /** Holds all a filter asks of one record, so the table itself is not read. */
        { name: 'owner_values', fields: ['ownerId', 'fieldKey', 'numberValue', 'dateValue'] },
        { name: 'once', fields: ['fieldKey', 'uniqueValue'], unique: true },
      ],
    },
    {
      /** What each record's fields point at, which answers "used in" from the other end. */
      name: 'ContentReference',
      tableName: 'content_references',
      derived: true,
      toolkit: { ...NO_TOOLKIT, softDelete: false },
      fields: [
        { name: 'ownerKind', type: 'enum', values: CONTENT_KINDS, required: true },
        { name: 'ownerId', type: 'reference', required: true },
        { name: 'fieldKey', type: 'string', required: true },
        { name: 'position', type: 'integer', required: true },
        { name: 'targetKind', type: 'enum', values: [...CONTENT_KINDS, 'file'], required: true },
        { name: 'targetId', type: 'reference', required: true },
      ],
      indexes: [
        { name: 'target', fields: ['targetKind', 'targetId'] },
        { name: 'owner', fields: ['ownerId'] },
      ],
    },
    {
      /** One file of entries: what it would do, whether somebody said yes, and how it went. */
      name: 'ContentImport',
      tableName: 'content_imports',
      indexes: [{ name: 'state', fields: ['state', 'createdAt'] }],
      toolkit: NO_TOOLKIT,
      fields: [
        { name: 'definitionId', type: 'reference', references: 'MetaobjectDefinition', required: true },
        { name: 'fileName', type: 'string', required: true },
        { name: 'state', type: 'enum', values: IMPORT_STATES, required: true },
        { name: 'source', type: 'text' },
        /** Rights of whoever confirmed it, columns left unread, and counts no list needs. */
        { name: 'details', type: 'json' },
        { name: 'lastRow', type: 'integer' },
        { name: 'totalRows', type: 'integer' },
        { name: 'createdRows', type: 'integer' },
        { name: 'updatedRows', type: 'integer' },
        { name: 'failedRows', type: 'integer' },
        { name: 'problems', type: 'json' },
        { name: 'userId', type: 'reference', references: 'User' },
        { name: 'userName', type: 'string' },
        { name: 'confirmedAt', type: 'datetime' },
        { name: 'finishedAt', type: 'datetime' },
      ],
    },
    {
      /**
       * What one import did to one entry. The version it left behind says
       * whether anybody has touched the entry since, and so whether undoing is
       * still safe.
       */
      name: 'ContentImportRow',
      tableName: 'content_import_rows',
      derived: true,
      toolkit: { ...NO_TOOLKIT, softDelete: false },
      fields: [
        { name: 'importId', type: 'reference', references: 'ContentImport', required: true },
        { name: 'rowNumber', type: 'integer', required: true },
        { name: 'entryId', type: 'reference', references: 'MetaobjectEntry', required: true },
        { name: 'action', type: 'enum', values: ['created', 'updated'], required: true },
        { name: 'entryVersion', type: 'integer', required: true },
        { name: 'previous', type: 'json' },
      ],
      indexes: [{ name: 'run', fields: ['importId', 'rowNumber'], unique: true }],
    },
    {
      /**
       * How far the value and reference indexes are built, one row a store and
       * scope. A list asks here before it filters by a field, because an index
       * half built answers with half the records.
       */
      name: 'ContentIndexRun',
      tableName: 'content_index_runs',
      derived: true,
      toolkit: { ...NO_TOOLKIT, softDelete: false },
      fields: [
        /** A content type's id, or `article`, `page` or `blog`. */
        { name: 'scope', type: 'string', required: true },
        { name: 'wantedPlan', type: 'string', required: true },
        { name: 'builtPlan', type: 'string' },
        { name: 'lastOwnerId', type: 'reference' },
        { name: 'doneRows', type: 'integer' },
        { name: 'totalRows', type: 'integer' },
        { name: 'repeatedValues', type: 'integer' },
        { name: 'updatedAt', type: 'datetime' },
      ],
      indexes: [{ name: 'scope', fields: ['scope'], unique: true }],
    },
    {
      /**
       * A content type whose pages moved, and how many of its entries have
       * their redirect already. The type is renamed at once; the rules, which
       * can be thousands, follow in batches that carry on after a restart.
       */
      name: 'ContentAddressMove',
      tableName: 'content_address_moves',
      derived: true,
      toolkit: { ...NO_TOOLKIT, softDelete: false },
      fields: [
        { name: 'definitionId', type: 'reference', references: 'MetaobjectDefinition', required: true },
        { name: 'fromAddress', type: 'string', required: true },
        { name: 'toAddress', type: 'string', required: true },
        { name: 'lastEntryId', type: 'reference' },
        { name: 'doneRows', type: 'integer' },
        { name: 'finishedAt', type: 'datetime' },
      ],
      indexes: [{ name: 'open', fields: ['finishedAt', 'createdAt'] }],
    },
  ],

  resources: [
    pageResource,
  pageRevisionResource,
    policyResource,
    menuResource,
    blogResource,
    blogPostResource,
    blogPostRevisionResource,
    earlierHandleResource,
    blogCommentResource,
    metaobjectDefinitionResource,
    metaobjectEntryResource,
    metaobjectEntryRevisionResource,
  ],

  routes: [
    { path: '/store/:handle/content/menus', screen: 'ListScreen', entity: 'Menu', permission: 'content.read' },
    { path: '/store/:handle/content/menus/new', screen: 'CreateScreen', entity: 'Menu', permission: 'content.publish' },
    { path: '/store/:handle/content/menus/:id', screen: 'DetailScreen', entity: 'Menu', permission: 'content.read' },
    { path: '/store/:handle/content/articles', screen: 'ListScreen', entity: 'BlogPost', permission: 'content.read' },
    { path: '/store/:handle/content/articles/new', screen: 'CreateScreen', entity: 'BlogPost', permission: 'content.manage' },
    { path: '/store/:handle/content/articles/:id', screen: 'DetailScreen', entity: 'BlogPost', permission: 'content.read' },
    { path: '/store/:handle/content/comments', screen: 'ListScreen', entity: 'BlogComment', permission: 'content.read' },
    { path: '/store/:handle/content/comments/:id', screen: 'DetailScreen', entity: 'BlogComment', permission: 'content.read' },
    { path: '/store/:handle/pages', screen: 'ListScreen', entity: 'Page', permission: 'content.read' },
    { path: '/store/:handle/pages/new', screen: 'CreateScreen', entity: 'Page', permission: 'content.manage' },
    { path: '/store/:handle/pages/:id', screen: 'DetailScreen', entity: 'Page', permission: 'content.read' },
    /**
     * Policies are listed and edited, never created or deleted from here.
     *
     * Which policies exist is decided by the platform, not by a merchant — a
     * theme asks for `shop.refund_policy` by name, so a merchant inventing a
     * seventh kind would produce a record nothing could ever read. Writing the
     * body is the merchant's job; deciding the set is not.
     */
    { path: '/store/:handle/settings/legal', screen: 'ListScreen', entity: 'Policy', permission: 'content.read' },
    { path: '/store/:handle/settings/legal/:id', screen: 'DetailScreen', entity: 'Policy', permission: 'content.read' },
    // Metaobjects are browsed definition-first: a merchant thinks "edit an
    // Author", not "edit entry 41". The key of the type is therefore part of the
    // path rather than a filter on a flat entry list.
    { path: '/store/:handle/content/metaobjects', screen: 'ListScreen', entity: 'MetaobjectDefinition', permission: 'content.read' },
    { path: '/store/:handle/settings/custom_data/metaobjects/create', screen: 'CreateScreen', entity: 'MetaobjectDefinition', permission: 'content.types.manage' },
    { path: '/store/:handle/settings/custom_data/metaobjects/:type', screen: 'DetailScreen', entity: 'MetaobjectDefinition', permission: 'content.read' },
    { path: '/store/:handle/content/metaobjects/entries/:type', screen: 'ListScreen', entity: 'MetaobjectEntry', permission: 'content.read' },
    { path: '/store/:handle/content/metaobjects/entries/:type/new', screen: 'CreateScreen', entity: 'MetaobjectEntry', permission: 'content.manage' },
    { path: '/store/:handle/content/metaobjects/entries/:type/:id', screen: 'DetailScreen', entity: 'MetaobjectEntry', permission: 'content.read' },
  ],

  /**
   * Rows the core rail already places; claiming them by id says who provides
   * them. Pages sits under Online Store and the rest under Content, which is
   * where the reference has them.
   */
  navigation: [
    {
      id: 'metaobjects',
      label: 'Metaobjects',
      labelKey: 'nav.store.metaobjects',
      path: '/store/:handle/content/metaobjects',
      parentId: 'content',
      section: 'primary',
      position: 41,
      permission: 'content.read',
    },
    {
      id: 'menus',
      label: 'Menus',
      labelKey: 'nav.store.menus',
      path: '/store/:handle/content/menus',
      parentId: 'content',
      section: 'primary',
      position: 43,
      permission: 'content.read',
    },
    {
      id: 'blog-posts',
      label: 'Blog posts',
      labelKey: 'nav.store.blogPosts',
      path: '/store/:handle/content/articles',
      parentId: 'content',
      section: 'primary',
      position: 44,
      permission: 'content.read',
    },
    {
      id: 'pages',
      label: 'Pages',
      labelKey: 'nav.store.pages',
      path: '/store/:handle/pages',
      parentId: 'online-store',
      section: 'sales-channels',
      position: 12,
      permission: 'content.read',
    },
  ],

  dashboards: [
    {
      id: 'content.recent-posts',
      label: 'Recent blog posts',
      slot: 'home',
      permission: 'content.read',
      size: 'large',
      kind: 'list',
      rows: 'recentPosts',
      href: '/store/:handle/content/articles',
      position: 10,
    },
    {
      id: 'content.comments-waiting',
      label: 'Comments to approve',
      slot: 'home',
      // Who may not decide on a comment has nothing waiting there.
      permission: 'content.publish',
      alsoNeeds: ['content.read'],
      size: 'small',
      kind: 'waiting',
      metric: 'commentsWaiting',
      href: '/store/:handle/content/comments?savedViewId=pending',
      position: 20,
    },
    {
      id: 'content.draft-posts',
      label: 'Drafts to finish',
      slot: 'home',
      permission: 'content.manage',
      alsoNeeds: ['content.read'],
      size: 'small',
      kind: 'waiting',
      metric: 'draftPosts',
      href: '/store/:handle/content/articles?savedViewId=hidden',
      position: 40,
    },
    {
      id: 'content.new-post',
      label: 'New post',
      slot: 'home',
      permission: 'content.manage',
      alsoNeeds: ['content.read'],
      size: 'small',
      kind: 'action',
      icon: 'edit',
      href: '/store/:handle/content/articles/new',
      position: 10,
    },
    {
      id: 'content.new-page',
      label: 'New page',
      slot: 'home',
      permission: 'content.manage',
      alsoNeeds: ['content.read'],
      size: 'small',
      kind: 'action',
      icon: 'plus',
      href: '/store/:handle/pages/new',
      position: 20,
    },
    {
      id: 'content.published-pages',
      label: 'Published pages',
      slot: 'analytics',
      permission: 'content.read',
      size: 'small',
      metric: 'publishedPages',
      href: '/store/:handle/pages?query=status%3Apublished',
      position: 50,
    },
  ],

  permissions: [
    { key: 'content.read', label: 'View content', description: 'Open pages and content types.', categories: ['organization', 'store'] },
    { key: 'content.manage', label: 'Manage content', description: 'Write pages, posts and entries, and edit them until they are on the site.', categories: ['organization', 'store'] },
    { key: 'content.publish', label: 'Publish content', description: 'Put content on the site and change what is there, including menus, blogs and policies.', categories: ['organization', 'store'] },
    { key: 'content.definitions.manage', label: 'Manage content types', description: 'Define new content types and their fields.', categories: ['organization'] },
    // Narrower than a role needs: these are what an app is given, and whoever holds the broad one holds them.
    { key: 'content.entries.read', label: 'View entries', description: 'Read the entries of content types.', categories: [], impliedBy: ['content.read'] },
    { key: 'content.entries.manage', label: 'Manage entries', description: 'Create, edit and delete entries.', categories: [], impliedBy: ['content.manage'] },
    { key: 'content.entries.publish', label: 'Publish entries', description: 'Show entries to visitors, or hide them.', categories: [], impliedBy: ['content.publish'] },
    { key: 'content.types.read', label: 'View content types', description: 'See content types and their fields.', categories: [], impliedBy: ['content.read'] },
    { key: 'content.types.manage', label: 'Change content types', description: 'Create, change and delete content types.', categories: [], impliedBy: ['content.definitions.manage'] },
  ],

  apiScopes: [
    {
      key: 'read_content', label: 'View content', family: 'Admin API', feature: 'Content',
      access: 'read', description: 'Read pages and entries of content types.',
      grants: ['content.read'],
    },
    {
      key: 'write_content', label: 'Manage content', family: 'Admin API', feature: 'Content',
      access: 'write', description: 'Create and change pages and entries of content types.',
      grants: ['content.read', 'content.manage', 'content.publish'],
    },
    {
      key: 'read_metaobjects', label: 'View entries', family: 'Admin API', feature: 'Entries of content types',
      access: 'read', description: 'Read entries, drafts included.',
      grants: ['content.entries.read'],
    },
    {
      key: 'write_metaobjects', label: 'Manage entries', family: 'Admin API', feature: 'Entries of content types',
      access: 'write', description: 'Create, change and delete entries. New ones stay drafts.',
      grants: ['content.entries.read', 'content.entries.manage'],
    },
    {
      key: 'publish_metaobjects', label: 'Publish entries', family: 'Admin API', feature: 'Entries of content types',
      access: 'write', description: 'Show entries to visitors, or hide them. Needs managing entries as well.',
      grants: ['content.entries.publish'],
    },
    {
      key: 'read_metaobject_definitions', label: 'View content types', family: 'Admin API', feature: 'Content types',
      access: 'read', description: 'See content types and their fields.',
      grants: ['content.types.read'],
    },
    {
      key: 'write_metaobject_definitions', label: 'Manage content types', family: 'Admin API', feature: 'Content types',
      access: 'write', description: 'Create and change content types, and delete ones without entries.',
      grants: ['content.types.read', 'content.types.manage'],
    },
  ],

  events: [
    { type: 'content.page.published', version: 1, label: 'Page published', description: 'A page became publicly visible; SEO updates the sitemap.', direction: 'emits' },
    { type: 'content.page.unpublished', version: 1, label: 'Page unpublished', description: 'A page was hidden.', direction: 'emits' },
    { type: 'content.page.deleted', version: 1, label: 'Page deleted', description: 'A page was deleted, published or not.', direction: 'emits' },
    { type: 'content.page.updated', version: 1, label: 'Page updated', description: 'A page was edited or restored.', direction: 'emits' },
    { type: 'content.blog.created', version: 1, label: 'Blog created', description: 'A new blog exists.', direction: 'emits' },
    { type: 'content.blog.updated', version: 1, label: 'Blog updated', description: 'A blog changed; carries the handle before and after.', direction: 'emits' },
    { type: 'content.blog.deleted', version: 1, label: 'Blog deleted', description: 'A blog was removed.', direction: 'emits' },
    { type: 'content.blog_post.created', version: 1, label: 'Blog post created', description: 'A draft post was started.', direction: 'emits' },
    { type: 'content.blog_post.updated', version: 1, label: 'Blog post updated', description: 'A post or its tags changed; carries the handle and blog before and after.', direction: 'emits' },
    { type: 'content.blog_post.published', version: 1, label: 'Blog post published', description: 'A post became visible to readers, at once or on its scheduled date.', direction: 'emits' },
    { type: 'content.blog_post.unpublished', version: 1, label: 'Blog post hidden', description: 'A visible post was hidden.', direction: 'emits' },
    { type: 'content.blog_post.deleted', version: 1, label: 'Blog post deleted', description: 'A post was removed.', direction: 'emits' },
    { type: 'content.comment.submitted', version: 1, label: 'Comment submitted', description: 'A visitor commented on a blog post.', direction: 'emits' },
    { type: 'content.comment.published', version: 1, label: 'Comment published', description: 'A comment became visible on the storefront.', direction: 'emits' },
    { type: 'content.comment.hidden', version: 1, label: 'Comment hidden', description: 'A visible comment was marked as spam or deleted.', direction: 'emits' },
    { type: 'content.definition.created', version: 1, label: 'Content type created', description: 'A merchant defined a new content type — no migration involved.', direction: 'emits', permission: 'content.types.read' },
    { type: 'content.definition.updated', version: 1, label: 'Content type changed', description: 'The fields or settings of a content type changed; carries the address before and after.', direction: 'emits', permission: 'content.types.read' },
    { type: 'content.definition.deleted', version: 1, label: 'Content type deleted', description: 'A content type and its entries were removed.', direction: 'emits', permission: 'content.types.read' },
    { type: 'content.entry.created', version: 1, label: 'Entry created', description: 'An entry of a content type was started.', direction: 'emits', permission: 'content.entries.read' },
    { type: 'content.entry.updated', version: 1, label: 'Entry updated', description: 'An entry changed.', direction: 'emits', permission: 'content.entries.read' },
    { type: 'content.entry.published', version: 1, label: 'Entry published', description: 'An entry became visible to readers.', direction: 'emits', permission: 'content.entries.read' },
    { type: 'content.entry.unpublished', version: 1, label: 'Entry hidden', description: 'A visible entry was hidden.', direction: 'emits', permission: 'content.entries.read' },
    { type: 'content.entry.deleted', version: 1, label: 'Entry deleted', description: 'An entry was removed.', direction: 'emits', permission: 'content.entries.read' },
    { type: 'content.field_definition.changed', version: 1, label: 'Custom field changed', description: 'A custom field of posts, pages or blogs was added, changed or removed.', direction: 'emits' },
  ],

  searchProviders: [
    { entity: 'Page', indexKey: 'pages', permission: 'content.read', fields: ['title', 'handle', 'body'] },
  ],

  lifecycle: { startup: 'lazy' },
};

export default contentManifest;
