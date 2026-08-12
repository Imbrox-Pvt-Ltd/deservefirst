'use server';

/**
 * Web · app/actions/collections.ts
 * Server actions for collection edits. Rules are saved as a whole set, matching
 * the API — a per-condition call would let the collection sit in a state the
 * rule engine cannot evaluate between two requests.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type {
  CollectionDto,
  CollectionSeoDto,
  ConditionDto,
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

async function call(
  handle: string,
  path: string,
  method: 'PATCH' | 'PUT' | 'POST',
  body: Record<string, unknown>,
): Promise<ActionResult<CollectionDto>> {

  try {
    const response = await apiFetch<CollectionDto>(
      `/catalog/collections${path}`,
      { method, body: JSON.stringify(body) },
    );
    revalidatePath(`/store/${handle}/collections`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, conflict: error.code === 'conflict' };
    }
    return { ok: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function saveCollectionDetails(
  handle: string,
  input: { id: string; version: number; title: string; description: string },
) {
  return call(handle, `/${input.id}`, 'PATCH', {
    version: input.version,
    title: input.title,
    description: input.description,
  });
}

export async function saveCollectionRules(
  handle: string,
  input: {
    id: string;
    version: number;
    match: 'all' | 'any';
    conditions: readonly ConditionDto[];
    exclusions: readonly ConditionDto[];
  },
) {
  return call(handle, `/${input.id}/rules`, 'PUT', {
    version: input.version,
    match: input.match,
    conditions: input.conditions,
    exclusions: input.exclusions,
  });
}

/** Creates a collection. It starts manual; the first condition makes it automated. */
export async function createCollection(
  handle: string,
  input: { title: string; description?: string; type: 'manual' | 'automated' },
) {
  return call(handle, '', 'POST', input);
}

/**
 * Saves a collection's search listing (**B42-003**).
 *
 * Its own action rather than part of `saveCollection`, mirroring pages and
 * products: a merchant editing the collection's rules must not silently
 * rewrite a meta description they tuned for search.
 *
 * Empty strings travel as-is. The API turns blank into null — that is what
 * makes "clear this field" mean "go back to the collection's own description"
 * — and normalising here as well would put the rule in two places that can
 * disagree.
 */
export async function saveCollectionSeo(
  handle: string,
  collectionId: string,
  fields: {
    title: string | null;
    description: string | null;
    canonicalUrl: string | null;
    noIndex: boolean;
    noFollow: boolean;
  },
): Promise<ActionResult<CollectionSeoDto>> {
  try {
    const response = await apiFetch<CollectionSeoDto>(
      `/catalog/collections/${collectionId}/seo`,
      { method: 'PATCH', body: JSON.stringify(fields) },
    );
    revalidatePath(`/store/${handle}/collections/${collectionId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not save the search listing.' };
  }
}

/**
 * This collection in one of the store's other languages (**B53-005**).
 *
 * The same pair the product screen has, against the endpoint the same core
 * routes serve — so a merchant who has translated a product finds the panel
 * where they expect it and behaving the way they expect.
 */
export async function readCollectionTranslations(
  collectionId: string,
  locale: string,
): Promise<ActionResult<ProductTranslationsDto>> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/catalog/collections/${collectionId}/translations?locale=${encodeURIComponent(locale)}`,
    );
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: 'Those translations could not be read.' };
  }
}

export async function saveCollectionTranslations(
  handle: string,
  collectionId: string,
  locale: string,
  values: Record<string, string>,
): Promise<ActionResult<ProductTranslationsDto>> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/catalog/collections/${collectionId}/translations`,
      { method: 'PATCH', body: JSON.stringify({ locale, values }) },
    );
    revalidatePath(`/store/${handle}/collections/${collectionId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: 'Those translations could not be saved.' };
  }
}
