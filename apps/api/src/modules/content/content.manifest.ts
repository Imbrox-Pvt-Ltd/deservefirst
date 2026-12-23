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

import type { ModuleManifest } from '@deservefirst/contracts';

import {
  metaobjectDefinitionResource,
  metaobjectEntryResource,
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
  ],

  capabilities: ['entities', 'resources', 'routes', 'navigation', 'permissions', 'events', 'search', 'dashboards', 'seo', 'jobs'],

  entities: [
    {
      name: 'Page',
      tableName: 'pages',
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
      toolkit: { metafields: false, tags: false, savedViews: false, seo: false, importExport: false },
    },
    {
      name: 'MetaobjectEntry',
      tableName: 'metaobject_entries',
      toolkit: { metafields: false, seo: false },
      translatableFields: ['handle'],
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
    { path: '/store/:handle/settings/policies', screen: 'ListScreen', entity: 'Policy', permission: 'content.read' },
    { path: '/store/:handle/settings/policies/:id', screen: 'DetailScreen', entity: 'Policy', permission: 'content.read' },
    // Metaobjects are browsed definition-first: a merchant thinks "edit an
    // Author", not "edit entry 41". The definition id is therefore part of the
    // path rather than a filter on a flat entry list.
    { path: '/store/:handle/content/metaobjects', screen: 'ListScreen', entity: 'MetaobjectDefinition', permission: 'content.read' },
    { path: '/store/:handle/content/metaobjects/new', screen: 'CreateScreen', entity: 'MetaobjectDefinition', permission: 'content.manage' },
    { path: '/store/:handle/content/metaobjects/:id', screen: 'DetailScreen', entity: 'MetaobjectDefinition', permission: 'content.read' },
    { path: '/store/:handle/content/metaobjects/:id/entries', screen: 'ListScreen', entity: 'MetaobjectEntry', permission: 'content.read' },
    { path: '/store/:handle/content/metaobjects/:id/entries/new', screen: 'CreateScreen', entity: 'MetaobjectEntry', permission: 'content.manage' },
    { path: '/store/:handle/content/metaobjects/:id/entries/:entryId', screen: 'DetailScreen', entity: 'MetaobjectEntry', permission: 'content.read' },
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
      id: 'content.published-pages',
      label: 'Published pages',
      slot: 'home',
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
  ],

  apiScopes: [
    {
      key: 'read_content', label: 'View content', family: 'Admin API', feature: 'Content',
      access: 'read', description: 'Read pages and metaobject entries.',
      grants: ['content.read'],
    },
    {
      key: 'write_content', label: 'Manage content', family: 'Admin API', feature: 'Content',
      access: 'write', description: 'Create and change pages and metaobject entries.',
      grants: ['content.read', 'content.manage', 'content.publish'],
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
    { type: 'content.definition.created', version: 1, label: 'Content type created', description: 'A merchant defined a new content type — no migration involved.', direction: 'emits' },
  ],

  searchProviders: [
    { entity: 'Page', indexKey: 'pages', permission: 'content.read', fields: ['title', 'handle', 'body'] },
  ],

  lifecycle: { startup: 'lazy' },
};

export default contentManifest;
