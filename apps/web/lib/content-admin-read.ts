/**
 * Web · lib/content-admin-read.ts
 * What the blog and page routes read besides the record itself.
 *
 * Every one of these costs its own control and never the screen: a writer who
 * may not read themes still gets to fix a typo.
 * Layer: web/lib (server).
 */

import { cache } from 'react';

import { usableTimeZone } from '@deservefirst/contracts';

import { ApiError, apiFetch } from './api';
import {
  contentRightsFrom, type BlogRecord, type ContentRights, type PostAuthor, type StoreClock,
} from './content-admin';
import { currentSession } from './stores';

/** Asked by the clock and by the rights below: one read per screen. */
const session = cache(currentSession);

async function orElse<T>(path: string, fallback: T): Promise<T> {
  try {
    return (await apiFetch<T>(path)).data ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * The store's clock.
 *
 * UTC only when this person may not read the store's settings; every screen
 * names the zone it used. Any other failure is thrown: a form that opened on
 * the wrong zone would schedule at the wrong hour.
 */
export async function storeClock(): Promise<StoreClock> {
  const [person, profile] = await Promise.all([
    session(),
    apiFetch<{ timeZone?: string }>('/auth/store-profile').then(
      ({ data }) => data,
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 403) return null;
        throw error;
      },
    ),
  ]);
  return { timeZone: usableTimeZone(profile?.timeZone), locale: person?.locale ?? 'en' };
}

/** Nothing at all when the session cannot be read. */
export const contentRights = async (): Promise<ContentRights> =>
  contentRightsFrom((await session())?.permissions);

/**
 * The live theme's other templates for one kind of record.
 *
 * Asked by kind first. An API without that question is asked for every template
 * instead: `templates/page.about.json` is `about` for a page.
 */
export async function alternateTemplates(kind: 'article' | 'blog' | 'page'): Promise<readonly string[]> {
  const asked = await orElse<{ suffixes?: readonly string[] } | null>(
    `/storefront/editor/templates?type=${kind}`,
    null,
  );
  if (asked?.suffixes) return [...asked.suffixes].sort();

  const editor = await orElse<{ templates?: readonly string[] } | null>('/storefront/editor', null);
  const pattern = new RegExp(`^templates/${kind}\\.([A-Za-z0-9_-]+)\\.(?:json|liquid)$`);
  const found = (editor?.templates ?? []).flatMap((path) => pattern.exec(path)?.[1] ?? []);
  return [...new Set(found)].sort();
}

/** Store staff. A byline that is only a name on old posts is not a person to pick. */
export async function staffAuthors(): Promise<readonly PostAuthor[]> {
  const all = await orElse<readonly PostAuthor[]>('/content/blog_posts/authors', []);
  return all.filter((author) => author.authorUserId !== null);
}

export const usedTags = () => orElse<readonly string[]>('/content/blog_posts/tags', []);

export const allBlogs = () => orElse<readonly BlogRecord[]>('/content/blogs?limit=250', []);

/** A fresh signed link to one record as it was last saved. Throws the refusal. */
export async function previewUrl(kind: 'pages' | 'blog_posts', id: string): Promise<string> {
  const { data } = await apiFetch<{ url: string }>(`/content/${kind}/${id}/preview-link`, {
    method: 'POST',
    body: '{}',
  });
  return data.url;
}
