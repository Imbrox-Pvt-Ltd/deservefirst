/**
 * Storefront · domain/blog-moves.ts
 * Which addresses stop working when a post or a blog is renamed or moved.
 *
 * A post lives at `/blogs/{blog}/{post}`, so three different edits break it:
 * its own handle, its blog's handle, and which blog it is in. And it lives
 * there once per language, where either segment may have its own translation —
 * renaming the English handle moves the French address only if the French one
 * was borrowing it.
 *
 * All of that is one question asked twice: what was this post's address in this
 * language, and what is it now.
 * Layer: domain (pure).
 */

export interface AddressMove {
  readonly from: string;
  readonly to: string;
}

/** A handle, and what it is called in each other published language. */
export interface Named {
  readonly handle: string;
  readonly translated: Readonly<Record<string, string>>;
}

export interface PostPlace {
  readonly blog: Named;
  readonly post: Named;
}

const inLocale = (named: Named, locale: string): string => named.translated[locale] ?? named.handle;

/**
 * The moves one post made, across every language the store publishes.
 *
 * `locales` excludes the default, whose address has no prefix. A language that
 * borrows both segments writes no rule of its own: the unprefixed rule already
 * applies under every prefix.
 */
export function postMoves(
  before: PostPlace,
  after: PostPlace,
  locales: readonly string[],
): readonly AddressMove[] {
  const pathOf = ({ blog, post }: PostPlace) => (locale: string | null) =>
    locale === null ? `/blogs/${blog.handle}/${post.handle}` : `/blogs/${inLocale(blog, locale)}/${inLocale(post, locale)}`;
  return pathMoves(pathOf(before), pathOf(after), locales);
}

/** The same question for anything with an address in each language; null asks for the plain one. */
export function pathMoves(
  before: (locale: string | null) => string,
  after: (locale: string | null) => string,
  locales: readonly string[],
): readonly AddressMove[] {
  const moves: AddressMove[] = [];
  const from = before(null);
  const to = after(null);
  if (from !== to) moves.push({ from, to });

  for (const locale of locales) {
    const was = before(locale);
    const now = after(locale);
    if (was === now || (was === from && now === to)) continue;
    const prefix = `/${locale.toLowerCase()}`;
    moves.push({ from: `${prefix}${was}`, to: `${prefix}${now}` });
  }
  return moves;
}

/** What an update event says about addresses, or null when nothing moved. */
export interface RenameNotice {
  readonly id: string | null;
  readonly handle: string;
  readonly previousHandle: string;
  readonly blogId: string | null;
  readonly previousBlogId: string | null;
  /** The merchant's answer, or null when the event did not carry one. */
  readonly createRedirect: boolean | null;
  /** A blog's own: whether every post beneath it gets a rule too. */
  readonly createPostRedirects: boolean;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/**
 * Reads an untyped event payload.
 *
 * Most updates are not renames, and a payload missing a handle must do nothing
 * rather than write half a rule.
 */
export function renameNotice(payload: unknown): RenameNotice | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const read = payload as Record<string, unknown>;
  const handle = text(read.handle);
  if (!handle) return null;

  const previousHandle = text(read.previousHandle) ?? handle;
  const blogId = text(read.blogId);
  const previousBlogId = text(read.previousBlogId) ?? blogId;
  if (previousHandle === handle && previousBlogId === blogId) return null;

  return {
    id: text(read.id) ?? text(read.postId),
    handle,
    previousHandle,
    blogId,
    previousBlogId,
    createRedirect: typeof read.createRedirect === 'boolean' ? read.createRedirect : null,
    createPostRedirects: read.createPostRedirects === true,
  };
}
