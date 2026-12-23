'use server';

/**
 * Web · app/actions/platform-modules.ts
 * Releasing a module: to nobody, to a list of stores, or to every store.
 *
 * Two endpoints stand behind one Save button, so the order is chosen for the
 * stores rather than for the code: the LIST is written before the state. Going
 * from public to selected the other way round would take the module away from
 * stores that are about to be named, for as long as the second call takes.
 *
 * The state is compared with what the operator was looking at first. The endpoint
 * takes no version, so this narrows the gap between two operators rather than
 * closing it: a write landing between the read and the save is still overwritten.
 *
 * A failure between the two is reported as what it is. `storesSaved` lets the
 * screen say the list was kept and the release state was not, instead of "that
 * did not work" over a change that half did.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import type { ModuleReleaseState, PlatformModuleStateDto, PlatformStoreRef } from '../../lib/types';

/** A failure as the props a screen renders: a catalogue key, or the runtime's words. */
export interface ReleaseFailure {
  readonly message: string;
  readonly messageValues?: Readonly<Record<string, string | number>>;
}

export type SaveReleaseResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: ReleaseFailure; readonly storesSaved: boolean };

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
  input: {
    /** Absent when only the list changed. */
    readonly state?: { readonly releaseState: ModuleReleaseState; readonly reason?: string };
    /** The state on the operator's screen when they began. */
    readonly expected: ModuleReleaseState;
    readonly add: readonly string[];
    readonly remove: readonly string[];
  },
): Promise<SaveReleaseResult> {
  const path = `/platform/module-states/${encodeURIComponent(moduleId)}`;
  let storesSaved = false;

  try {
    const { data } = await apiFetch<PlatformModuleStateDto[]>('/platform/module-states');
    const current = data.find((module) => module.moduleId === moduleId);
    if (current && current.releaseState !== input.expected) {
      return { ok: false, error: { message: 'platform.module.stale' }, storesSaved: false };
    }
    if (input.add.length > 0 || input.remove.length > 0) {
      await apiFetch(`${path}/stores`, {
        method: 'PUT',
        body: JSON.stringify({ add: input.add, remove: input.remove }),
      });
      storesSaved = true;
    }
    if (input.state) {
      await apiFetch(path, { method: 'PUT', body: JSON.stringify(input.state) });
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: refusal(error), storesSaved };
  } finally {
    revalidatePath('/platform', 'layout');
  }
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
