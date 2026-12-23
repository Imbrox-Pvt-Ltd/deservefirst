'use server';

/**
 * Web · app/actions/platform-modules.ts
 * Releasing a module: to nobody, to a list of stores, or to every store.
 *
 * The order of the two writes, and what a failure between them means, are in
 * `lib/module-release.ts`.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import { saveRelease, type ReleaseEdit } from '../../lib/module-release';
import type { PlatformStoreRef } from '../../lib/types';

/** A failure as the props a screen renders: a catalogue key, or the runtime's words. */
export interface ReleaseFailure {
  readonly message: string;
  readonly messageValues?: Readonly<Record<string, string | number>>;
}

export type SaveReleaseResult =
  | { readonly ok: true; readonly version: number | undefined }
  | {
      readonly ok: false;
      readonly error: ReleaseFailure;
      readonly storesSaved: boolean;
      /** Somebody else's change landed first, and this one was not applied. */
      readonly conflict: boolean;
      readonly version: number | undefined;
    };

export interface StorePage {
  readonly stores: readonly PlatformStoreRef[];
  /** Where the next page starts, or null when this was the last. */
  readonly after: string | null;
}

export type StorePageResult =
  | ({ readonly ok: true } & StorePage)
  | { readonly ok: false; readonly error: ReleaseFailure };

interface PlatformStoreRow {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
}

function search(query: string, after: string | null): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set('query', query.trim());
  if (after) params.set('after', after);
  const text = params.toString();
  return text ? `?${text}` : '';
}

function nextPage(meta: Awaited<ReturnType<typeof apiFetch>>['meta']): string | null {
  return meta.pagination?.hasNextPage ? meta.pagination.endCursor : null;
}

export async function saveModuleRelease(
  moduleId: string,
  input: ReleaseEdit,
): Promise<SaveReleaseResult> {
  const outcome = await saveRelease(
    async (path, body) =>
      (await apiFetch<unknown>(path, { method: 'PUT', body: JSON.stringify(body) })).data,
    moduleId,
    input,
  );
  revalidatePath('/platform', 'layout');
  if (outcome.ok) return outcome;
  const { cause, ...rest } = outcome;
  return { ...rest, error: refusal(cause) };
}

/** The stores already on this module's list. */
export async function listModuleStores(
  moduleId: string,
  query: string,
  after: string | null,
): Promise<StorePageResult> {
  try {
    const { data, meta } = await apiFetch<PlatformStoreRef[]>(
      `/platform/module-states/${encodeURIComponent(moduleId)}/stores${search(query, after)}`,
    );
    return { ok: true, stores: data, after: nextPage(meta) };
  } catch (error) {
    return { ok: false, error: refusal(error) };
  }
}

/** Every store on the platform, for the picker. */
export async function findPlatformStores(
  query: string,
  after: string | null,
): Promise<StorePageResult> {
  try {
    const { data, meta } = await apiFetch<PlatformStoreRow[]>(
      `/platform/stores${search(query, after)}`,
    );
    return {
      ok: true,
      stores: data.map(({ id, name, handle }) => ({ storeId: id, name, handle })),
      after: nextPage(meta),
    };
  } catch (error) {
    return { ok: false, error: refusal(error) };
  }
}
