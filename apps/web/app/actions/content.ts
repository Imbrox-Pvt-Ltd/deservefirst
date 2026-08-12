'use server';

/**
 * Web · app/actions/content.ts
 * Server actions for pages, content types and their entries.
 *
 * Publishing is its own action rather than a field on the save, mirroring the
 * service: making a page live has an effect beyond the record, and a generic
 * form save must not be able to trigger it by accident.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type {
  MetaobjectDefinitionDto,
  MetaobjectEntryDto,
  MetaobjectFieldDto,
  PageDto,
  PageSeoDto,
  ProductTranslationsDto,
} from '../../lib/types';

export interface ActionResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
  readonly conflict?: boolean;
  /** The refusal's catalogue key and values (§4.9.4 / §9.24). */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

async function call<T>(
  handle: string,
  path: string,
  method: 'POST' | 'PATCH',
  body: Record<string, unknown>,
  revalidate: readonly string[],
): Promise<ActionResult<T>> {
  try {
    const response = await apiFetch<T>(
      path,
      { method, body: JSON.stringify(body) },
    );
    for (const entry of revalidate) revalidatePath(`/store/${handle}${entry}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, conflict: error.code === 'conflict' };
    }
    return { ok: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

// --- pages -------------------------------------------------------------------

export async function createPage(handle: string, input: { title: string; body?: string }) {
  return call<PageDto>(handle, '/content/pages', 'POST', input, ['/pages']);
}

export async function savePage(
  handle: string,
  id: string,
  version: number,
  patch: { title?: string; body?: string; handle?: string },
) {
  return call<PageDto>(handle, `/content/pages/${id}`, 'PATCH', { version, ...patch }, [
    '/pages',
    `/pages/${id}`,
  ]);
}

/**
 * A copy of a page, as a draft.
 *
 * Returns the new page so the screen can go straight to it: a duplicate a
 * merchant then has to find in the list is a duplicate they are not sure was
 * made.
 */
/**
 * Puts an earlier version's content back.
 *
 * A POST, not a PATCH with the old body: the server decides what a restore
 * restores — title and body, never the handle or the published status — so a
 * screen cannot widen it by sending more fields.
 */
export async function restorePageRevision(handle: string, id: string, revisionId: string) {
  return call<PageDto>(
    handle,
    `/content/pages/${id}/revisions/${revisionId}/restore`,
    'POST',
    {},
    ['/pages', `/pages/${id}`],
  );
}

/**
 * Promises to publish a page at a moment, or withdraws the promise.
 *
 * One action for both, because clearing the date IS un-scheduling — two paths
 * for one decision is how they drift.
 */
export async function schedulePage(
  handle: string,
  id: string,
  version: number,
  scheduledAt: string | null,
) {
  return call<PageDto>(handle, `/content/pages/${id}/schedule`, 'POST', { version, scheduledAt }, [
    '/pages',
    `/pages/${id}`,
  ]);
}

export async function duplicatePage(handle: string, id: string) {
  return call<PageDto>(handle, `/content/pages/${id}/duplicate`, 'POST', {}, ['/pages']);
}

export async function setPageStatus(
  handle: string,
  id: string,
  version: number,
  status: 'draft' | 'published',
) {
  return call<PageDto>(handle, `/content/pages/${id}/status`, 'POST', { version, status }, [
    '/pages',
    `/pages/${id}`,
  ]);
}

// --- content types -------------------------------------------------------------

export async function createDefinition(
  handle: string,
  input: {
    type: string;
    name: string;
    description?: string | null;
    fields: readonly MetaobjectFieldDto[];
    displayNameKey?: string | null;
  },
) {
  return call<MetaobjectDefinitionDto>(handle, '/content/metaobject-definitions', 'POST', input, [
    '/content/metaobjects',
  ]);
}

export async function saveDefinition(
  handle: string,
  id: string,
  version: number,
  patch: {
    name?: string;
    description?: string | null;
    fields?: readonly MetaobjectFieldDto[];
    displayNameKey?: string | null;
  },
) {
  return call<MetaobjectDefinitionDto>(
    handle,
    `/content/metaobject-definitions/${id}`,
    'PATCH',
    { version, ...patch },
    ['/content/metaobjects', `/content/metaobjects/${id}`],
  );
}

// --- entries -------------------------------------------------------------------

export async function createEntry(
  handle: string,
  definitionId: string,
  values: Record<string, unknown>,
) {
  return call<MetaobjectEntryDto>(handle, '/content/metaobjects', 'POST', { definitionId, values }, [
    `/content/metaobjects/${definitionId}`,
  ]);
}

export async function saveEntry(
  handle: string,
  definitionId: string,
  id: string,
  version: number,
  patch: { values?: Record<string, unknown>; status?: 'draft' | 'published' },
) {
  return call<MetaobjectEntryDto>(
    handle,
    `/content/metaobjects/${id}`,
    'PATCH',
    { version, ...patch },
    [`/content/metaobjects/${definitionId}`, `/content/metaobjects/${definitionId}/entries/${id}`],
  );
}

export async function createMenu(
  storeHandle: string,
  input: { title: string; handle: string },
) {
  // An empty menu, not a menu with a default item. A merchant adding "Main
  // menu" has not asked for a Home link, and guessing one they then delete is
  // worse than an empty list.
  return call<{ id: string }>(storeHandle, '/content/menus', 'POST', { ...input, items: [] }, [
    '/content/menus',
  ]);
}

export async function createBlogPost(
  storeHandle: string,
  input: { title: string; body: string },
) {
  // A draft with no date. Publishing is a separate decision, and a post that
  // went live the moment it was created is the wrong default in every case.
  return call<{ id: string }>(
    storeHandle,
    '/content/blog_posts',
    'POST',
    { ...input, status: 'draft', publishedAt: null },
    ['/content/articles'],
  );
}

/**
 * The search listing for a page.
 *
 * Its own action, matching its own endpoint: the sidebar saves these without
 * touching the body, so a body edit cannot quietly rewrite a meta description
 * somebody tuned.
 */
export async function savePageSeo(
  handle: string,
  pageId: string,
  fields: {
    title: string | null;
    description: string | null;
    canonicalUrl: string | null;
    noIndex: boolean;
    noFollow: boolean;
  },
): Promise<ActionResult<PageSeoDto>> {
  try {
    const response = await apiFetch<PageSeoDto>(`/content/pages/${pageId}/seo`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
    });
    revalidatePath(`/store/${handle}/pages/${pageId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not save the search listing.' };
  }
}

/**
 * This page in one of the store's other languages (**B54-005**).
 *
 * The API has served this pair since Batch 54 and only the product and
 * collection SCREENS could reach it, so translating a page meant calling the
 * endpoint by hand — a capability that exists and cannot be used is the same
 * shape as a panel that saves nowhere, seen from the other side.
 */
export async function readPageTranslations(
  pageId: string,
  locale: string,
): Promise<ActionResult<ProductTranslationsDto>> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/pages/${pageId}/translations?locale=${encodeURIComponent(locale)}`,
    );
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: 'Those translations could not be read.' };
  }
}

export async function savePageTranslations(
  handle: string,
  pageId: string,
  locale: string,
  values: Record<string, string>,
): Promise<ActionResult<ProductTranslationsDto>> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/pages/${pageId}/translations`,
      { method: 'PATCH', body: JSON.stringify({ locale, values }) },
    );
    revalidatePath(`/store/${handle}/pages/${pageId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: 'Those translations could not be saved.' };
  }
}
