/**
 * Content · contracts/comments.ts
 * What a visitor wrote under a blog post, as the rest of the platform sees it.
 *
 * Listing is served by the generic read surface from this declaration, so
 * status, blog and post filters are the list engine's and not a second
 * implementation. Every write is a named moderation action in
 * `api/comment.controller.ts`.
 *
 * `ipHash` and `userAgent` are `internal`: they exist to recognise a repeat
 * sender, and a list handed to every integration is no place for them.
 * Layer: contracts (pure types).
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

export const blogCommentResource: ResourceDefinition = {
  name: 'BlogComment',
  entity: 'BlogComment',
  pluralName: 'Comments',
  urlSegment: 'comments',
  aggregateRoot: 'BlogComment',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'postId', type: 'reference', references: 'BlogPost', required: true, indexed: true, filterable: true },
    { name: 'blogId', type: 'reference', references: 'Blog', required: true, indexed: true, filterable: true },
    { name: 'authorName', type: 'string', required: true, filterable: true, sortable: true, searchable: true },
    { name: 'authorEmail', type: 'string', required: true, filterable: true, searchable: true },
    // Plain text as the visitor typed it. Escaped wherever it is rendered.
    { name: 'body', type: 'text', required: true, searchable: true },
    {
      name: 'status',
      type: 'enum',
      values: ['pending', 'published', 'spam', 'removed'],
      required: true,
      filterable: true,
      sortable: true,
      indexed: true,
    },
    // A keyed hash, never an address. See `infrastructure/comment-ip-hash.ts`.
    { name: 'ipHash', type: 'string', visibility: 'internal' },
    { name: 'userAgent', type: 'string', visibility: 'internal' },
    // What the automatic check found, and a digest for spotting repeated text.
    { name: 'spamScore', type: 'integer', visibility: 'internal' },
    { name: 'spamReasons', type: 'json', visibility: 'internal' },
    { name: 'bodyHash', type: 'string', visibility: 'internal' },
    { name: 'publishedAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'createdAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail'],
  columns: [
    { field: 'body', label: 'Comment', defaultVisible: true, position: 0 },
    { field: 'authorName', label: 'Author', defaultVisible: true, position: 1 },
    { field: 'status', label: 'Status', defaultVisible: true, position: 2 },
    { field: 'createdAt', label: 'Date', defaultVisible: true, position: 3 },
  ],
  permissions: { read: 'content.read', write: 'content.manage', delete: 'content.manage' },
};

/** Longest accepted value per field. The storefront form checks the same numbers. */
export const COMMENT_LIMITS = { authorName: 100, authorEmail: 254, body: 5000, userAgent: 255 } as const;

/** Carried by every comment event. No visitor data: subscribers can be apps. */
export interface CommentEventPayload {
  readonly commentId: string;
  readonly postId: string;
  readonly blogId: string;
}

/** How many comments one post has. `published` is the number readers see. */
export interface PostCommentCount {
  readonly published: number;
  readonly pending: number;
}

/**
 * Comment counts for a page of posts, in one read.
 *
 * Every id asked for is answered, with zeros when it has no comments, so a
 * caller never has to tell "none" from "not found".
 */
export interface PostCommentCountPort {
  countsForPosts(postIds: readonly string[]): Promise<ReadonlyMap<string, PostCommentCount>>;
}
