/**
 * Storefront · infrastructure/storefront-comments.ts
 * Blog comments as the storefront's port asks for them.
 *
 * Two things happen here on purpose. A visitor's address is hashed before it
 * reaches the content module, so nothing past this file has ever held one. And
 * the email a visitor gave is dropped on the way out, so no theme can print it.
 * Layer: infrastructure.
 */

import type { StorefrontComments } from '../api/storefront-ports';

/** The slice of the content module's comment service this needs. */
export interface CommentSource {
  policyOf(blogId: string): Promise<string>;
  published(postId: string): Promise<
    readonly {
      readonly id: string;
      readonly authorName: string;
      readonly body: string;
      readonly createdAt: Date;
      readonly publishedAt: Date | null;
    }[]
  >;
  publishedCounts(blogId: string): Promise<ReadonlyMap<string, number>>;
  submit(input: {
    readonly postId: string;
    readonly blogId: string;
    readonly authorName: string;
    readonly authorEmail: string;
    readonly body: string;
    readonly ipHash: string | null;
    readonly userAgent: string | null;
    readonly trapped?: boolean;
    readonly elapsedMs?: number | null;
  }): Promise<{ readonly status: string } | null>;
}

export function storefrontCommentsFor(
  storeId: string,
  source: CommentSource,
  hashIp: (storeId: string, ip: string) => string,
): StorefrontComments {
  return {
    policyOf: (blogId) => source.policyOf(blogId),
    publishedCounts: (blogId) => source.publishedCounts(blogId),
    published: async (postId) =>
      (await source.published(postId)).map((comment) => ({
        id: comment.id,
        author: comment.authorName,
        content: comment.body,
        createdAt: comment.createdAt,
        updatedAt: comment.publishedAt ?? comment.createdAt,
      })),
    submit: ({ clientIp, ...input }) =>
      source.submit({ ...input, ipHash: clientIp ? hashIp(storeId, clientIp) : null }),
  };
}
