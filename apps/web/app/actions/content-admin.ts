'use server';

/**
 * Web · app/actions/content-admin.ts
 * Every write the blog and page screens make.
 *
 * Each answers with the refusal's own key, its values and the field it is
 * about, so a form can say what to fix, beside the thing to fix, in the
 * reader's language. A save that takes two requests returns the record as it
 * then stood even when the second is refused: the version has moved, and a
 * retry that did not know that would be told somebody else changed it.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { storePaths } from '@deservefirst/contracts';

import { ApiError, apiFetch } from '../../lib/api';
import type { BlogRecord, ContentResult, ListingForm, PostRecord } from '../../lib/content-admin';
import type { FileDto, PageDto } from '../../lib/types';

function refused(error: unknown): ContentResult<never> {
  if (error instanceof ApiError) {
    return {
      ok: false,
      error: error.message,
      reason: error.reason,
      params: error.params,
      field: error.pointer,
      conflict: error.code === 'conflict',
    };
  }
  return { ok: false, error: error instanceof Error ? error.message : undefined };
}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await apiFetch<T>(path, {
    method,
    // An empty JSON body is refused by the API; a write with nothing to say sends `{}`.
    body: JSON.stringify(body ?? {}),
  });
  return response.data;
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

const listingBody = (listing: ListingForm) => ({
  title: orNull(listing.title),
  description: orNull(listing.description),
  canonicalUrl: orNull(listing.canonicalUrl),
  noIndex: listing.noIndex,
  noFollow: listing.noFollow,
});

/** The record, then its listing. The listing never costs the record. */
async function withListing<T extends { readonly id: string }>(
  saved: T,
  path: string,
  listing: ListingForm | null,
): Promise<ContentResult<T>> {
  if (!listing) return { ok: true, data: saved };
  try {
    await send(`${path}/${saved.id}/seo`, 'PATCH', listingBody(listing));
    return { ok: true, data: saved };
  } catch (error) {
    const refusal = refused(error);
    return { ...refusal, field: refusal.field ? `seo.${refusal.field}` : 'seo', data: saved };
  }
}

// --- posts -------------------------------------------------------------------

export async function savePost(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: ListingForm | null,
): Promise<ContentResult<PostRecord>> {
  try {
    const saved = target
      ? await send<PostRecord>(`/content/blog_posts/${target.id}`, 'PATCH', {
          version: target.version,
          ...patch,
        })
      : await send<PostRecord>('/content/blog_posts', 'POST', patch);
    revalidatePath(storePaths.articles(handle));
    return await withListing(saved, '/content/blog_posts', listing);
  } catch (error) {
    return refused(error);
  }
}

export async function duplicatePost(handle: string, id: string): Promise<ContentResult<PostRecord>> {
  try {
    const data = await send<PostRecord>(`/content/blog_posts/${id}/duplicate`, 'POST');
    revalidatePath(storePaths.articles(handle));
    return { ok: true, data };
  } catch (error) {
    return refused(error);
  }
}

export async function deletePost(handle: string, id: string): Promise<ContentResult<true>> {
  try {
    await send(`/content/blog_posts/${id}`, 'DELETE');
    revalidatePath(storePaths.articles(handle));
    return { ok: true, data: true };
  } catch (error) {
    return refused(error);
  }
}

/** The server decides what comes back: never the address, the visibility or the date. */
export async function restorePost(
  handle: string,
  id: string,
  revisionId: string,
): Promise<ContentResult<PostRecord>> {
  try {
    const data = await send<PostRecord>(
      `/content/blog_posts/${id}/revisions/${revisionId}/restore`,
      'POST',
    );
    revalidatePath(storePaths.articles(handle));
    return { ok: true, data };
  } catch (error) {
    return refused(error);
  }
}

export interface BulkOutcome {
  readonly succeeded: readonly string[];
  readonly failed: readonly { readonly id: string; readonly reason: string | null; readonly message: string }[];
}

export async function bulkPosts(
  handle: string,
  action: 'publish' | 'unpublish' | 'delete' | 'add_tags' | 'remove_tags',
  ids: readonly string[],
  tags: readonly string[] = [],
): Promise<ContentResult<BulkOutcome>> {
  try {
    const data = await send<BulkOutcome>('/content/blog_posts/bulk', 'POST', { action, ids, tags });
    revalidatePath(storePaths.articles(handle));
    return { ok: true, data };
  } catch (error) {
    return refused(error);
  }
}

// --- blogs -------------------------------------------------------------------

export async function saveBlog(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: ListingForm | null,
): Promise<ContentResult<BlogRecord>> {
  try {
    const saved = target
      ? await send<BlogRecord>(`/content/blogs/${target.id}`, 'PATCH', {
          version: target.version,
          ...patch,
        })
      : await send<BlogRecord>('/content/blogs', 'POST', patch);
    revalidatePath(`/store/${handle}/content/blogs`);
    return await withListing(saved, '/content/blogs', listing);
  } catch (error) {
    return refused(error);
  }
}

/** `moveTo` files the posts under another blog first; without it they block the delete. */
export async function deleteBlog(
  handle: string,
  id: string,
  moveTo?: string,
): Promise<ContentResult<true>> {
  try {
    const query = moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : '';
    await send(`/content/blogs/${id}${query}`, 'DELETE');
    revalidatePath(storePaths.articles(handle));
    revalidatePath(`/store/${handle}/content/blogs`);
    return { ok: true, data: true };
  } catch (error) {
    return refused(error);
  }
}

// --- pages -------------------------------------------------------------------

/** What to do about who can see a page, after its content is saved. */
export type PageVisibilityChange =
  | { readonly kind: 'visible' }
  | { readonly kind: 'hidden' }
  | { readonly kind: 'scheduled'; readonly at: string };

type SavedPage = PageDto & { readonly removedFromBody?: readonly string[] };

export async function savePageRecord(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: ListingForm | null,
  visibility: PageVisibilityChange | null,
): Promise<ContentResult<SavedPage>> {
  let saved: SavedPage | undefined;
  try {
    let current = target;
    if (!current) {
      saved = await send<SavedPage>('/content/pages', 'POST', patch);
      current = saved;
    }
    // Creating reads the title, body and address; the template is a second write.
    if (target || patch.templateSuffix) {
      const next = await send<SavedPage>(`/content/pages/${current.id}`, 'PATCH', {
        version: current.version,
        ...(target ? patch : { templateSuffix: patch.templateSuffix }),
      });
      saved = { ...next, removedFromBody: next.removedFromBody ?? saved?.removedFromBody };
    }

    const removedFromBody = saved?.removedFromBody;
    const keep = (page: PageDto): SavedPage => ({ ...page, removedFromBody });
    const step = async (path: string, body: Record<string, unknown>) => {
      saved = keep(
        await send<PageDto>(`/content/pages/${saved!.id}/${path}`, 'POST', {
          version: saved!.version,
          ...body,
        }),
      );
    };

    if (visibility?.kind === 'visible' && saved!.status !== 'published') {
      await step('status', { status: 'published' });
    } else if (visibility && visibility.kind !== 'visible') {
      if (saved!.status === 'published') await step('status', { status: 'draft' });
      if (visibility.kind === 'scheduled') await step('schedule', { scheduledAt: visibility.at });
      else if (saved!.scheduledAt) await step('schedule', { scheduledAt: null });
    }

    revalidatePath(`/store/${handle}/pages`);
    return await withListing(saved!, '/content/pages', listing);
  } catch (error) {
    if (saved) revalidatePath(`/store/${handle}/pages`);
    return { ...refused(error), data: saved };
  }
}

export async function deletePage(handle: string, id: string): Promise<ContentResult<true>> {
  try {
    await send(`/content/pages/${id}`, 'DELETE');
    revalidatePath(`/store/${handle}/pages`);
    return { ok: true, data: true };
  } catch (error) {
    return refused(error);
  }
}

export async function bulkPages(
  handle: string,
  action: 'publish' | 'unpublish' | 'delete',
  ids: readonly string[],
): Promise<ContentResult<BulkOutcome>> {
  try {
    const data = await send<BulkOutcome>('/content/pages/bulk', 'POST', { action, ids });
    revalidatePath(`/store/${handle}/pages`);
    return { ok: true, data };
  } catch (error) {
    return refused(error);
  }
}

// --- images ------------------------------------------------------------------

/** The store's images for a chooser, newest first. */
export async function findImages(query: string): Promise<ContentResult<readonly FileDto[]>> {
  const search = new URLSearchParams({ status: 'ready', kind: 'image' });
  if (query.trim() !== '') search.set('query', query.trim());
  try {
    const { data } = await apiFetch<readonly FileDto[]>(`/files/files?${search.toString()}`);
    return { ok: true, data: data.filter((file) => file.mimeType.startsWith('image/')) };
  } catch (error) {
    return refused(error);
  }
}
