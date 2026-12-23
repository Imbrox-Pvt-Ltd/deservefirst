/**
 * Content · domain/blog.ts
 * Blogs and their posts.
 *
 * Deliberately close to `Page`, because it is nearly the same thing with two
 * differences that matter: a post belongs to a blog, and a post can be
 * scheduled. Everything else — handles, draft/published, SEO — behaves the same
 * way on purpose, so a merchant who has learned pages already knows this.
 * Layer: domain (pure).
 */

import { handleFrom } from '@deservefirst/contracts';

import { ContentInvariantError } from './content';

export type PostStatus = 'draft' | 'published';

export interface Blog {
  readonly id: string;
  readonly title: string;
  readonly handle: string;
  /** Merchants moderate comments elsewhere; this records the policy only. */
  readonly commentPolicy: 'closed' | 'moderated' | 'open';
  /** Which alternative `blog.{suffix}` template renders it. Null for the default. */
  readonly templateSuffix?: string | null;
  readonly createdAt?: Date | null;
  readonly updatedAt?: Date | null;
  readonly version: number;
}

/**
 * A post's image: a file from the store's library, plus how THIS post
 * describes it.
 *
 * The address is copied onto the post when the image is chosen, as a product's
 * image is, so a page of posts renders without asking the files module for
 * each one.
 */
export interface PostImage {
  readonly fileId: string;
  readonly url: string;
  readonly alt: string;
  readonly width: number | null;
  readonly height: number | null;
}

export interface BlogPost {
  readonly id: string;
  readonly blogId: string;
  readonly title: string;
  readonly handle: string;
  readonly body: string;
  readonly excerpt: string | null;
  /** The byline as readers see it. Text, so it survives the person leaving. */
  readonly author: string | null;
  /** The staff account behind the byline, when there is one. */
  readonly authorUserId?: string | null;
  readonly image?: PostImage | null;
  readonly templateSuffix?: string | null;
  /** When readers were told it is public; null while it still has to be. */
  readonly announcedAt?: Date | null;
  readonly createdAt?: Date | null;
  readonly updatedAt?: Date | null;
  readonly status: PostStatus;
  /**
   * When it goes live. May be in the future, which is what scheduling IS —
   * `status: 'published'` with a future date means "will publish", and the
   * storefront asks `isVisible` rather than reading the status.
   */
  readonly publishedAt: Date | null;
  readonly version: number;
}

/** In plain letters as addresses always were, or in any script as they are made now. */
const isAddress = (handle: string): boolean => /^[a-z0-9][a-z0-9-]*$/.test(handle) || (handle !== '' && handleFrom(handle) === handle);

export function assertBlogValid(blog: Blog): void {
  if (blog.title.trim().length === 0) throw new ContentInvariantError('title', 'is required', 'content.error.titleRequired');
  if (!isAddress(blog.handle)) {
    throw new ContentInvariantError('handle', 'must be lowercase letters, digits and hyphens, as `handleFrom` spells them', 'menu.error.handleInvalid');
  }
}

/** What a title and a byline may hold, which is what their columns hold. */
export const POST_TEXT_MAX = 255;

export function assertPostValid(post: BlogPost): void {
  if (post.title.trim().length === 0) throw new ContentInvariantError('title', 'is required', 'content.error.titleRequired');
  for (const field of ['title', 'author'] as const) {
    if ((post[field] ?? '').length > POST_TEXT_MAX) {
      throw new ContentInvariantError(
        field,
        `must be ${POST_TEXT_MAX} characters or fewer`,
        field === 'title' ? 'blog.title.tooLong' : undefined,
        { max: POST_TEXT_MAX },
      );
    }
  }
  if (!isAddress(post.handle)) {
    throw new ContentInvariantError('handle', 'must be lowercase letters, digits and hyphens, as `handleFrom` spells them', 'menu.error.handleInvalid');
  }
  if (post.blogId.trim().length === 0) {
    throw new ContentInvariantError('blogId', 'a post must belong to a blog', 'blogPost.blog.missing');
  }

  if (post.status === 'published' && post.publishedAt === null) {
    throw new ContentInvariantError('publishedAt', 'a published post needs a date');
  }
}

/**
 * Whether the storefront should show this post right now.
 *
 * Asked instead of reading `status`, because a scheduled post is `published`
 * with a future date — a storefront that filtered on status alone would publish
 * every scheduled post immediately, which is the whole point of scheduling and
 * exactly the bug that would reach a customer before anybody noticed.
 */
export function isVisible(post: BlogPost, now: Date): boolean {
  if (post.status !== 'published') return false;
  if (post.publishedAt === null) return false;
  return post.publishedAt.getTime() <= now.getTime();
}

/** Posts waiting for their date, for the "Scheduled" view. */
export function isScheduled(post: BlogPost, now: Date): boolean {
  return post.status === 'published' && post.publishedAt !== null && !isVisible(post, now);
}
