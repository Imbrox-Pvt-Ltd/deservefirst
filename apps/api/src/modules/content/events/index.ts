/**
 * Content · events/index.ts
 * Events this module emits. Publication matters to SEO, which listens to keep
 * the sitemap current (§34.1).
 * Layer: events.
 */

export const CONTENT_EVENTS = {
  pagePublished: 'content.page.published',
  pageUnpublished: 'content.page.unpublished',
  /** `{ postId, handle, previousHandle, blogId, previousBlogId, createRedirect }` — moves leave a 301. */
  blogPostUpdated: 'content.blog_post.updated',
  /** `{ blogId, handle, previousHandle, createRedirect, createPostRedirects }`. */
  blogUpdated: 'content.blog.updated',
  definitionCreated: 'content.definition.created',
} as const;

export type ContentEventType = (typeof CONTENT_EVENTS)[keyof typeof CONTENT_EVENTS];
