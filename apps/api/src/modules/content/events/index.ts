/**
 * Content · events/index.ts
 * Events this module emits. Publication matters to SEO, which listens to keep
 * the sitemap current (§34.1).
 * Layer: events.
 */

export const CONTENT_EVENTS = {
  pagePublished: 'content.page.published',
  pageUnpublished: 'content.page.unpublished',
  pageUpdated: 'content.page.updated',
  /** `{ pageId, handle, wasVisible }`, for a draft as well: a menu may link to one. */
  pageDeleted: 'content.page.deleted',
  blogCreated: 'content.blog.created',
  blogUpdated: 'content.blog.updated',
  blogDeleted: 'content.blog.deleted',
  blogPostCreated: 'content.blog_post.created',
  blogPostUpdated: 'content.blog_post.updated',
  blogPostPublished: 'content.blog_post.published',
  blogPostUnpublished: 'content.blog_post.unpublished',
  blogPostDeleted: 'content.blog_post.deleted',
  definitionCreated: 'content.definition.created',
  definitionUpdated: 'content.definition.updated',
  definitionDeleted: 'content.definition.deleted',
  entryCreated: 'content.entry.created',
  entryUpdated: 'content.entry.updated',
  entryPublished: 'content.entry.published',
  entryUnpublished: 'content.entry.unpublished',
  /** Carries `wasVisible`, as a post's does. */
  entryDeleted: 'content.entry.deleted',
  /** A custom field was added, changed or removed, so what themes may read moved. */
  fieldDefinitionChanged: 'content.field_definition.changed',
  commentSubmitted: 'content.comment.submitted',
  commentPublished: 'content.comment.published',
  commentHidden: 'content.comment.hidden',
} as const;

/**
 * What `content.blog_post.updated` carries.
 *
 * Both halves of the address, before and after, on EVERY update — equal when
 * nothing moved. A post lives at `/blogs/{blog}/{post}`, so moving it to
 * another blog changes its URL exactly as a rename does, and a subscriber that
 * records redirects has to be able to tell either happened.
 */
export interface BlogPostUpdatedPayload extends Record<string, unknown> {
  readonly postId: string;
  readonly handle: string;
  readonly previousHandle: string;
  readonly blogId: string;
  readonly previousBlogId: string;
  readonly status: 'draft' | 'published';
  /** Whether the old address was being served, so a link to it can exist. */
  readonly wasVisible: boolean;
  /** False when the merchant asked for no redirect; a subscriber must not write one. */
  readonly createRedirect: boolean;
}

export type ContentEventType = (typeof CONTENT_EVENTS)[keyof typeof CONTENT_EVENTS];
