'use server';

/**
 * Web · app/actions/platform-module-history.ts
 * Who changed a module's release, a page at a time.
 *
 * Its own file rather than another export beside the writes: this one only
 * reads, and a screen asking for page two of a history should not be importing
 * the thing that turns modules off.
 * Layer: web/actions.
 */

import { apiFetch, refusal } from '../../lib/api';
import type { ModuleReleaseState } from '../../lib/types';
import type { ReleaseFailure } from './platform-modules';

/** One recorded change: to the release state, or to the list of stores. */
export interface ModuleHistoryEntry {
  readonly id: string;
  readonly at: string;
  readonly actorName: string | null;
  readonly action: 'state' | 'stores';
  readonly from: ModuleReleaseState | null;
  readonly to: ModuleReleaseState | null;
  readonly reason: string | null;
  readonly storesAdded: number;
  readonly storesRemoved: number;
}

export type ModuleHistoryResult =
  | {
      readonly ok: true;
      readonly entries: readonly ModuleHistoryEntry[];
      /** Where the next page starts, or null when this was the last. */
      readonly after: string | null;
    }
  | { readonly ok: false; readonly error: ReleaseFailure };

export async function listModuleHistory(
  moduleId: string,
  after: string | null,
): Promise<ModuleHistoryResult> {
  try {
    const search = after ? `?${new URLSearchParams({ after })}` : '';
    const { data, meta } = await apiFetch<ModuleHistoryEntry[]>(
      `/platform/module-states/${encodeURIComponent(moduleId)}/history${search}`,
    );
    return {
      ok: true,
      entries: data,
      after: meta.pagination?.hasNextPage ? meta.pagination.endCursor : null,
    };
  } catch (error) {
    return { ok: false, error: refusal(error) };
  }
}
