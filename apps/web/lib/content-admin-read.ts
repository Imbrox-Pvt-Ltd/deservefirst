/**
 * Web · lib/content-admin-read.ts
 * What the blog and page routes read besides the record itself.
 *
 * Except for the rights, every one of these costs its own control and never the screen: a writer who
 * may not read themes still gets to fix a typo.
 * Layer: web/lib (server).
 */

import { apiFetch } from './api';
import {
  contentRightsFrom, type BlogRecord, type ContentRights, type PostAuthor,
} from './content-admin';
import { currentSession } from './stores';

async function orElse<T>(path: string, fallback: T): Promise<T> {
  try {
    return (await apiFetch<T>(path)).data ?? fallback;
  } catch {
    return fallback;
  }
}

/** Throws when nobody can say. "You may not" would be a guess, and so would "you may". */
export const contentRights = async (): Promise<ContentRights> =>
  contentRightsFrom((await currentSession())?.permissions);

/** The live theme's other templates for one kind of record. */
export async function alternateTemplates(kind: 'article' | 'blog' | 'page'): Promise<readonly string[]> {
  const asked = await orElse<{ suffixes?: readonly string[] } | null>(
    `/storefront/editor/templates?type=${kind}`,
    null,
  );
  return [...(asked?.suffixes ?? [])].sort();
}

/** Store staff. A byline that is only a name on old posts is not a person to pick. */
export async function staffAuthors(): Promise<readonly PostAuthor[]> {
  const all = await orElse<readonly PostAuthor[]>('/content/blog_posts/authors', []);
  return all.filter((author) => author.authorUserId !== null);
}

export const usedTags = () => orElse<readonly string[]>('/content/blog_posts/tags', []);

/** The store's first blog first, which is where a new post goes, here and in the API. */
export const allBlogs = () =>
  orElse<readonly BlogRecord[]>('/content/blogs?limit=250&order=createdAt+asc', []);

/** A fresh signed link to one record as it was last saved. Throws the refusal. */
export async function previewUrl(kind: 'pages' | 'blog_posts', id: string): Promise<string> {
  const { data } = await apiFetch<{ url: string }>(`/content/${kind}/${id}/preview-link`, {
    method: 'POST',
    body: '{}',
  });
  return data.url;
}
