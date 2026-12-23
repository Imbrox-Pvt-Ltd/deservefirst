/**
 * Content · domain/blog-post-input.ts
 * What a merchant may put in a post's smaller fields: tags, template, policy.
 *
 * One place, because the same tag reaches a post four ways — create, save, a
 * bulk action and a copy — and a rule applied to three of them is how a store
 * ends up with "Linen" and "linen " in one picker.
 * Layer: domain (pure).
 */

import type { Blog } from './blog';
import { ContentInvariantError } from './content';

export const TAG_MAX_LENGTH = 255;
export const TAGS_MAX = 250;
export const BULK_MAX = 250;

/** Case does not make a tag different: readers and URLs do not see it. */
export const tagKey = (tag: string): string => tag.trim().toLowerCase();

/** Trimmed, without blanks or repeats, in alphabetical order. */
export function cleanTags(input: readonly unknown[]): readonly string[] {
  const kept = new Map<string, string>();
  for (const raw of input) {
    const tag = String(raw ?? '').replace(/\s+/g, ' ').trim();
    if (tag === '') continue;
    if (tag.length > TAG_MAX_LENGTH) {
      throw new ContentInvariantError(
        'tags',
        `a tag may be ${TAG_MAX_LENGTH} characters or fewer`,
        'blogPost.tag.tooLong',
        { max: TAG_MAX_LENGTH },
      );
    }
    // The first spelling wins, so adding "sale" does not rename "Sale".
    if (!kept.has(tagKey(tag))) kept.set(tagKey(tag), tag);
  }
  if (kept.size > TAGS_MAX) {
    throw new ContentInvariantError(
      'tags',
      `a post may have ${TAGS_MAX} tags or fewer`,
      'blogPost.tags.tooMany',
      { max: TAGS_MAX },
    );
  }
  return [...kept.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * The template suffix, or null for the theme's default.
 *
 * It becomes part of a file name, so only the characters a theme file may use
 * are accepted.
 */
export function cleanTemplateSuffix(raw: unknown): string | null {
  const suffix = String(raw ?? '').trim();
  if (suffix === '') return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(suffix)) {
    throw new ContentInvariantError(
      'templateSuffix',
      'may only contain letters, digits, hyphens and underscores',
      'content.templateSuffix.invalid',
    );
  }
  return suffix;
}

/**
 * The comment policy, from the word the API uses.
 *
 * Stored as `closed`, which the storefront has read since it was written, and
 * spoken as `disabled`. Both are accepted so a client of either age works.
 */
export function commentPolicyFrom(raw: unknown): Blog['commentPolicy'] {
  if (raw === 'disabled' || raw === 'closed') return 'closed';
  if (raw === 'moderated' || raw === 'open') return raw;
  throw new ContentInvariantError(
    'commentPolicy',
    'must be disabled, moderated or open',
    'blog.commentPolicy.unknown',
  );
}
