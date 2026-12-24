/**
 * Content · contracts/index.ts
 * The only surface other modules may import.
 * Layer: contracts (pure types).
 */

import { ENTRY_ORDERS, type ResourceDefinition } from '@deservefirst/contracts';

export interface PageSummary {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly status: 'draft' | 'published';
}

export interface PagePublishedPayload {
  readonly pageId: string;
  readonly handle: string;
  /** SEO listens for this to keep the sitemap current (§34.1). */
  readonly path: string;
}

export const pageResource: ResourceDefinition = {
  name: 'Page',
  entity: 'Page',
  pluralName: 'Pages',
  urlSegment: 'pages',
  aggregateRoot: 'Page',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', required: true, filterable: true, sortable: true, searchable: true, translatable: true },
    { name: 'handle', type: 'handle', unique: true, indexed: true, filterable: true, translatable: true },
    { name: 'body', type: 'richtext', searchable: true, translatable: true },
    { name: 'status', type: 'enum', values: ['draft', 'published'], filterable: true, sortable: true },
    { name: 'templateSuffix', type: 'string', filterable: true },
    { name: 'publishedAt', type: 'datetime', filterable: true, sortable: true, emptyLast: true },
    /**
     * When this page should publish itself.
     *
     * Separate from `publishedAt`, which records when it DID. Batch 16 refused
     * to draw a date picker because nothing would have acted on it — the
     * storefront asks whether a page is published and never compares a date to
     * now. This is the field the central scheduler acts on, and it is cleared
     * the moment it is honoured so a published page carries no stale promise.
     */
    { name: 'scheduledAt', type: 'datetime', filterable: true, sortable: true, emptyLast: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'title', label: 'Title', defaultVisible: true, position: 0 },
    { field: 'status', label: 'Visibility', defaultVisible: true, position: 1 },
    { field: 'publishedAt', label: 'Published', defaultVisible: true, position: 2 },
  ],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

/**
 * A saved version of a page's content.
 *
 * Batch 16 shipped History and said plainly what it was not: the timeline
 * records THAT a page changed and which fields moved, and keeps no copy of the
 * body, so there was nothing to restore to. This is the table that was missing.
 *
 * A row is written on every content save, holding the title and body as they
 * then stood. Restoring is an ordinary save of those values rather than a
 * rewrite of the page's past — so the restore itself is versioned too, and a
 * merchant who restores the wrong version can leave again the way they came.
 *
 * Not the aggregate's own list: a page with two years of edits should not carry
 * two years of bodies into memory every time somebody opens it.
 */
export const pageRevisionResource: ResourceDefinition = {
  name: 'PageRevision',
  entity: 'PageRevision',
  pluralName: 'PageRevisions',
  urlSegment: 'page-revisions',
  aggregateRoot: 'PageRevision',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'pageId', type: 'string', required: true, indexed: true, filterable: true },
    /** The page's `version` when this content was saved — what the merchant sees. */
    { name: 'pageVersion', type: 'integer', required: true, sortable: true },
    { name: 'title', type: 'string', required: true },
    { name: 'body', type: 'richtext' },
    /** Its custom fields then, by definition id. Null for a version from before they were kept. */
    { name: 'customFields', type: 'json' },
    /** Who saved it, so the list can say more than when. */
    { name: 'authorName', type: 'string' },
    /** How this version came to exist — a save, or a restore of an earlier one. */
    { name: 'reason', type: 'enum', values: ['saved', 'restored'], required: true, filterable: true },
    /** Set on a `restored` row: which version it was restored from. */
    { name: 'restoredFromVersion', type: 'integer' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: false, rest: false, visibility: 'internal' },
  /**
   * No screen of its own. Versions are read on the page they belong to, and a
   * route to a bare revision list would be a screen with no merchant question
   * behind it.
   */
  screens: [],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

/**
 * A store's published policies — refund, privacy, terms, shipping.
 *
 * A content record like a page, not a settings field, because that is what one
 * is: a title and a body a merchant writes, that a shopper reads at a URL and
 * that a theme links to from a footer and a product page.
 *
 * Modelled separately from `Page` even though the shape is nearly identical,
 * for one reason a shared table would lose: which policy a record IS matters.
 * A theme asks for `shop.refund_policy` by name, so the KIND has to be a
 * closed set the platform understands, not a handle a merchant can rename into
 * something no theme will find.
 */
export const policyResource: ResourceDefinition = {
  name: 'Policy',
  entity: 'Policy',
  pluralName: 'Policies',
  urlSegment: 'policies',
  aggregateRoot: 'Policy',
  fields: [
    { name: 'id', type: 'id' },
    // Closed, because themes address these by name.
    {
      name: 'policyType',
      type: 'enum',
      values: ['refund', 'privacy', 'terms_of_service', 'shipping', 'subscription', 'contact'],
      required: true,
      indexed: true,
      filterable: true,
    },
    { name: 'title', type: 'string', required: true, filterable: true, searchable: true, translatable: true },
    /**
     * The address, and NOT translatable — decided in Batch 64 (**B63-004**).
     *
     * Every other entity on this platform earned a translated handle because
     * its handle is a merchant's own words. A policy's is not: it is derived
     * from a closed six-value KIND vocabulary this platform owns, and
     * `/policies/refund-policy` is the address themes, the checkout and every
     * payment provider's compliance check already know. Declaring it
     * translatable said the opposite for eleven batches — it is why the panel
     * had to withhold a field the entity advertised.
     *
     * A merchant who genuinely wants `/politique-de-remboursement` has two
     * ways to it that do not move this one: a PAGE, whose handle is theirs and
     * has been translatable since Batch 61, or a redirect rule.
     */
    { name: 'handle', type: 'handle', unique: true, indexed: true, filterable: true },
    { name: 'body', type: 'richtext', searchable: true, translatable: true },
    /**
     * A policy with no body is one the merchant has not written.
     *
     * Themes test `shop.refund_policy.body != blank` before linking to it,
     * which is the behaviour we want: an unwritten policy should not appear in
     * a footer as a link to an empty page.
     */
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  /**
   * No generic REST list, deliberately — the controller owns reading these.
   *
   * The generic reader returns ROWS, and rows are the wrong answer here. The
   * six kinds are a closed set that themes address by name, so a store which
   * has written none still has six answers, and "you have not written a refund
   * policy" is the single most useful thing this screen can say. A row list
   * would show nothing and read as a feature that does not exist — which is
   * what the Policies section did before this.
   *
   * Same reasoning as `storeDomainResource` next door: the declaration still
   * earns its place by defining the entity, its columns and its screens.
   */
  api: { graphql: true, rest: false, visibility: 'public' },
  screens: ['list', 'detail'],
  columns: [
    { field: 'title', label: 'Title', defaultVisible: true, position: 0 },
    { field: 'policyType', label: 'Kind', defaultVisible: true, position: 1 },
    { field: 'updatedAt', label: 'Updated', defaultVisible: true, position: 2 },
  ],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

export const metaobjectDefinitionResource: ResourceDefinition = {
  name: 'MetaobjectDefinition',
  entity: 'MetaobjectDefinition',
  pluralName: 'MetaobjectDefinitions',
  urlSegment: 'metaobject-definitions',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'type', type: 'string', unique: true, indexed: true, filterable: true, searchable: true },
    { name: 'name', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
    { name: 'description', type: 'text' },
    { name: 'fields', type: 'json' },
    { name: 'displayNameKey', type: 'string' },
    /** Fields taken off the type. Kept, with what entries hold in them, until somebody erases them. */
    { name: 'hiddenFields', type: 'json' },
    // What a type switches on: `ContentTypeSettings` in the shared contracts.
    { name: 'hasPages', type: 'boolean', filterable: true },
    { name: 'address', type: 'string', filterable: true },
    { name: 'listTitle', type: 'string', translatable: true },
    { name: 'entryOrder', type: 'enum', values: ENTRY_ORDERS },
    { name: 'listTemplateSuffix', type: 'string' },
    { name: 'seoTitleKey', type: 'string' },
    { name: 'seoDescriptionKey', type: 'string' },
    { name: 'thumbnailKey', type: 'string' },
    { name: 'onStorefront', type: 'boolean' },
    { name: 'translatable', type: 'boolean' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  permissions: { read: 'content.types.read', write: 'content.types.manage' },
};

export const metaobjectEntryResource: ResourceDefinition = {
  name: 'MetaobjectEntry',
  entity: 'MetaobjectEntry',
  pluralName: 'MetaobjectEntries',
  urlSegment: 'metaobjects',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'definitionId', type: 'reference', references: 'MetaobjectDefinition', indexed: true, filterable: true },
    { name: 'handle', type: 'handle', indexed: true, filterable: true, searchable: true },
    { name: 'values', type: 'json' },
    { name: 'status', type: 'enum', values: ['draft', 'published'], filterable: true },
    /** What the entry is called, kept beside its values so a list can sort by it. */
    { name: 'displayName', type: 'string', filterable: true, sortable: true, searchable: true, emptyLast: true },
    /** Its text without markup, which is what a search looks through. */
    { name: 'searchText', type: 'text', searchable: true, visibility: 'internal' },
    /** As a post's: `published` with a date still to come is scheduled. */
    { name: 'publishedAt', type: 'datetime', filterable: true, sortable: true, emptyLast: true },
    /** When the entry was announced as visible, so a scheduled one is announced once. */
    { name: 'announcedAt', type: 'datetime', visibility: 'internal' },
    { name: 'authorUserId', type: 'reference', references: 'User', visibility: 'private' },
    { name: 'authorName', type: 'string' },
    { name: 'templateSuffix', type: 'string' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  permissions: { read: 'content.entries.read', write: 'content.entries.manage' },
};

/** An entry as it stood at one save. Its address, dates and visibility are not in it. */
export const metaobjectEntryRevisionResource: ResourceDefinition = {
  name: 'MetaobjectEntryRevision',
  entity: 'MetaobjectEntryRevision',
  pluralName: 'MetaobjectEntryRevisions',
  urlSegment: 'metaobject-revisions',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'entryId', type: 'reference', references: 'MetaobjectEntry', required: true },
    { name: 'entryVersion', type: 'integer', required: true, sortable: true },
    { name: 'displayName', type: 'string' },
    { name: 'values', type: 'json' },
    { name: 'authorName', type: 'string' },
    { name: 'reason', type: 'enum', values: ['saved', 'restored'], required: true },
    { name: 'restoredFromVersion', type: 'integer' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: false, rest: false, visibility: 'internal' },
  screens: [],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

/**
 * A storefront menu.
 *
 * Its items are a tree and live in one JSON column rather than a table of rows
 * with parent pointers. A menu is always read and written whole — nobody edits
 * one item of it — so the join buys nothing and costs the ordering guarantees a
 * tree needs.
 */
export const menuResource: ResourceDefinition = {
  name: 'Menu',
  entity: 'Menu',
  pluralName: 'Menus',
  urlSegment: 'menus',
  aggregateRoot: 'Menu',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', required: true, filterable: true, sortable: true, searchable: true, translatable: true },
    { name: 'handle', type: 'handle', unique: true, indexed: true, filterable: true },
    { name: 'items', type: 'json' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'title', label: 'Title', defaultVisible: true, position: 0 },
    { field: 'handle', label: 'Handle', defaultVisible: true, position: 1 },
  ],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

export const blogResource: ResourceDefinition = {
  name: 'Blog',
  entity: 'Blog',
  pluralName: 'Blogs',
  urlSegment: 'blogs',
  aggregateRoot: 'Blog',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', required: true, filterable: true, sortable: true, searchable: true, translatable: true },
    { name: 'handle', type: 'handle', unique: true, indexed: true, filterable: true, translatable: true },
    { name: 'commentPolicy', type: 'enum', values: ['closed', 'moderated', 'open'], filterable: true },
    { name: 'templateSuffix', type: 'string', filterable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  /**
   * No generic REST list: this module's own controller serves these paths.
   *
   * The generic reader returns a row, and a row is not the whole record — tags,
   * the search listing and the image live beside it, and filtering by a tag is
   * a question about another table. Same decision, same reason, as files.
   */
  api: { graphql: true, rest: false, visibility: 'public' },
  /**
   * No screens of its own.
   *
   * The captured nav says "Blog posts", not "Blogs" — a merchant manages posts
   * and the blog they sit in is a field on the post. Declaring list/detail here
   * would put a screen in the admin that the reference product does not have,
   * which is the drift that turns "matches the reference" into "similar to it".
   * Its REST surface is this module's controller, because an app importing
   * posts needs one.
   */
  screens: [],
  columns: [
    { field: 'title', label: 'Title', defaultVisible: true, position: 0 },
    { field: 'commentPolicy', label: 'Comments', defaultVisible: true, position: 1 },
  ],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

export const blogPostResource: ResourceDefinition = {
  name: 'BlogPost',
  entity: 'BlogPost',
  pluralName: 'Blog posts',
  urlSegment: 'blog_posts',
  aggregateRoot: 'BlogPost',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'blogId', type: 'reference', references: 'Blog', required: true, indexed: true, filterable: true },
    { name: 'title', type: 'string', required: true, filterable: true, sortable: true, searchable: true, translatable: true },
    { name: 'handle', type: 'handle', indexed: true, filterable: true, translatable: true },
    { name: 'body', type: 'richtext', searchable: true, translatable: true },
    { name: 'excerpt', type: 'text', translatable: true },
    { name: 'author', type: 'string', filterable: true, sortable: true, emptyLast: true },
    /** The staff account behind the byline. The name is kept as text beside it. */
    { name: 'authorUserId', type: 'string', filterable: true },
    /** The library file, and what a page needs to draw it without a second read. */
    { name: 'imageFileId', type: 'string' },
    { name: 'imageUrl', type: 'text' },
    { name: 'imageAlt', type: 'text' },
    { name: 'imageWidth', type: 'integer' },
    { name: 'imageHeight', type: 'integer' },
    { name: 'templateSuffix', type: 'string', filterable: true },
    { name: 'status', type: 'enum', values: ['draft', 'published'], filterable: true, sortable: true },
    // Sortable and filterable because "scheduled" is a view over this, not a
    // separate status — see `isVisible`.
    { name: 'publishedAt', type: 'datetime', filterable: true, sortable: true, emptyLast: true },
    /**
     * A post has NO `scheduledAt`, deliberately.
     *
     * Batch 21 copied one here alongside the page field and nothing ever acted
     * on it — a declared column that was never served. A post already schedules
     * by a different and better model: `published` with a future `publishedAt`,
     * which the storefront gates through `isVisible`. Two mechanisms for one
     * behaviour is how they come to disagree, so this one is the one that
     * stays.
     */
    /**
     * When the platform noticed this post had become public.
     *
     * NOT a second schedule. `publishedAt` alone decides what a reader sees;
     * this records that the event was sent, so a scheduled post announces
     * itself — and clears the cached blog page — exactly once.
     */
    { name: 'announcedAt', type: 'datetime', visibility: 'internal' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  /**
   * No generic REST list: this module's own controller serves these paths.
   *
   * The generic reader returns a row, and a row is not the whole record — tags,
   * the search listing and the image live beside it, and filtering by a tag is
   * a question about another table. Same decision, same reason, as files.
   */
  api: { graphql: true, rest: false, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'title', label: 'Title', defaultVisible: true, position: 0 },
    { field: 'status', label: 'Visibility', defaultVisible: true, position: 1 },
    { field: 'publishedAt', label: 'Published', defaultVisible: true, position: 2 },
  ],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

/** What a record was called before a rename; see `infrastructure/sql-earlier-handles.ts`. */
export const earlierHandleResource: ResourceDefinition = {
  name: 'EarlierHandle',
  entity: 'EarlierHandle',
  pluralName: 'EarlierHandles',
  urlSegment: 'earlier-handles',
  aggregateRoot: 'EarlierHandle',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'kind', type: 'string', required: true },
    { name: 'scope', type: 'string', required: true },
    { name: 'was', type: 'string', required: true },
    { name: 'subjectId', type: 'string', required: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: false, rest: false, visibility: 'internal' },
  screens: [],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

/**
 * A saved version of a post's content — the page's design, one entity along.
 *
 * It carries the excerpt as well, because a post's excerpt is wording a
 * merchant writes and would want back. It does not carry the handle, the blog
 * or the visibility, so restoring old words can neither move a URL nor publish
 * a post that has been taken down.
 */
export const blogPostRevisionResource: ResourceDefinition = {
  name: 'BlogPostRevision',
  entity: 'BlogPostRevision',
  pluralName: 'BlogPostRevisions',
  urlSegment: 'blog-post-revisions',
  aggregateRoot: 'BlogPostRevision',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'postId', type: 'string', required: true, indexed: true, filterable: true },
    { name: 'postVersion', type: 'integer', required: true, sortable: true },
    { name: 'title', type: 'string', required: true },
    { name: 'body', type: 'richtext' },
    { name: 'excerpt', type: 'text' },
    { name: 'customFields', type: 'json' },
    { name: 'authorName', type: 'string' },
    { name: 'reason', type: 'enum', values: ['saved', 'restored'], required: true, filterable: true },
    { name: 'restoredFromVersion', type: 'integer' },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: false, rest: false, visibility: 'internal' },
  screens: [],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

export * from './comments';
/** How a field's kind is stored, for whoever reads the values themselves. */
export { canNameEntry, fieldTypeOf, valueTypeOf, type MetaobjectFieldDefinition } from '../domain';
