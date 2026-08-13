'use server';

/**
 * Web · app/actions/content-editing.ts
 * Saving menus and blog posts.
 *
 * Both send the version they were loaded at. The API decides the outcome from
 * affected rows, so a second editor who saved first wins and this one is told to
 * reload — rather than the last write silently erasing the first.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { storePaths } from '@deservefirst/contracts';

import { ApiError, apiFetch } from '../../lib/api';
import type {
  BlogDto,
  BlogPostSeoDto,
  MenuItemDto,
  ProductTranslationsDto,
} from '../../lib/types';

export interface EditResult {
  readonly ok: boolean;
  readonly error?: string;
}

function failed(error: unknown): { ok: false; error: string } {
  return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
}

export async function saveMenu(
  handle: string,
  id: string,
  version: number,
  patch: { title: string; items: readonly MenuItemDto[] },
): Promise<EditResult> {
  try {
    await apiFetch(`/content/menus/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version, ...patch }),
    });
    revalidatePath(storePaths.menus(handle));
    revalidatePath(storePaths.menu(handle, id));
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

export async function saveBlogPost(
  handle: string,
  id: string,
  version: number,
  patch: {
    title?: string;
    body?: string;
    status?: 'draft' | 'published';
    /** ISO string, or null to clear. Absent means "leave it alone". */
    publishedAt?: string | null;
  },
): Promise<EditResult> {
  try {
    await apiFetch(`/content/blog_posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version, ...patch }),
    });
    revalidatePath(storePaths.articles(handle));
    revalidatePath(storePaths.article(handle, id));
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

/**
 * Saves a blog post's search listing (**B42-003**).
 *
 * Returns the stored fields rather than just `ok`, unlike `saveBlogPost` above:
 * the panel shows what the API normalised — a blank becoming null — instead of
 * what was typed, so the merchant sees the value that will actually render.
 */
export async function saveBlogPostSeo(
  handle: string,
  id: string,
  fields: {
    title: string | null;
    description: string | null;
    canonicalUrl: string | null;
    noIndex: boolean;
    noFollow: boolean;
  },
): Promise<EditResult & { data?: BlogPostSeoDto }> {
  try {
    const response = await apiFetch<BlogPostSeoDto>(`/content/blog_posts/${id}/seo`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
    });
    revalidatePath(storePaths.article(handle, id));
    return { ok: true, data: response.data };
  } catch (error) {
    return failed(error);
  }
}

/**
 * This article in one of the store's other languages (**B54-005**).
 *
 * An article is the entity most worth translating — it is all copy — and until
 * now the only way to translate one was to call the endpoint by hand.
 *
 * `reason` and `params` travel so the panel can render the refusal in the
 * merchant's own language (§4.9.4 / §9.24); the English message is the
 * fallback and what a log wants either way.
 */
export async function readArticleTranslations(
  id: string,
  locale: string,
): Promise<{ ok: boolean; data?: ProductTranslationsDto; error?: string; reason?: string; params?: Readonly<Record<string, string | number>> }> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/blog_posts/${id}/translations?locale=${encodeURIComponent(locale)}`,
    );
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return failed(error);
  }
}

export async function saveArticleTranslations(
  handle: string,
  id: string,
  locale: string,
  values: Record<string, string>,
): Promise<{ ok: boolean; data?: ProductTranslationsDto; error?: string; reason?: string; params?: Readonly<Record<string, string | number>> }> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/blog_posts/${id}/translations`,
      { method: 'PATCH', body: JSON.stringify({ locale, values }) },
    );
    revalidatePath(storePaths.article(handle, id));
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return failed(error);
  }
}

/**
 * Renaming a blog (**B55-005**).
 *
 * The title only — a blog's handle is its URL, and moving it is the §37.6
 * decision this batch does not take. `reason` and `params` travel so the screen
 * can say why in the merchant's own language (§4.9.4 / §9.24).
 */
export async function renameBlog(
  handle: string,
  id: string,
  version: number,
  title: string,
): Promise<{
  ok: boolean;
  data?: BlogDto;
  error?: string;
  reason?: string;
  params?: Readonly<Record<string, string | number>>;
}> {
  try {
    const response = await apiFetch<BlogDto>(`/content/blogs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version, title }),
    });
    revalidatePath(`/store/${handle}/content/blogs`);
    revalidatePath(`/store/${handle}/content/blogs/${id}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return failed(error);
  }
}

/** This blog in one of the store's other languages (**B55-005**). */
export async function readBlogTranslations(
  id: string,
  locale: string,
): Promise<{ ok: boolean; data?: ProductTranslationsDto; error?: string; reason?: string; params?: Readonly<Record<string, string | number>> }> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/blogs/${id}/translations?locale=${encodeURIComponent(locale)}`,
    );
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return failed(error);
  }
}

export async function saveBlogTranslations(
  handle: string,
  id: string,
  locale: string,
  values: Record<string, string>,
): Promise<{ ok: boolean; data?: ProductTranslationsDto; error?: string; reason?: string; params?: Readonly<Record<string, string | number>> }> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/blogs/${id}/translations`,
      { method: 'PATCH', body: JSON.stringify({ locale, values }) },
    );
    revalidatePath(`/store/${handle}/content/blogs/${id}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return failed(error);
  }
}
