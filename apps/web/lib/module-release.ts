/**
 * Web · lib/module-release.ts
 * What a change to a module's release state does, worked out before it is made.
 *
 * Pure, because this is the text an operator reads before taking something away
 * from stores: it has to be testable without a browser, and it must never claim
 * more than it knows. A list that is only partly loaded says so (`more`) rather
 * than presenting its first page as everybody affected.
 * Layer: web/lib.
 */

import type { ModuleReleaseState, PlatformModuleStateDto, PlatformStoreRef } from './types';

export const RELEASE_STATES: readonly ModuleReleaseState[] = ['off', 'selected', 'public'];

export function isReleaseState(value: unknown): value is ModuleReleaseState {
  return typeof value === 'string' && (RELEASE_STATES as readonly string[]).includes(value);
}

/** The stores an edit touches. `allExcept` with no stores listed is every store. */
export type AffectedStores =
  | { readonly kind: 'none' }
  | { readonly kind: 'all' }
  | { readonly kind: 'allExcept'; readonly stores: readonly PlatformStoreRef[]; readonly more: boolean }
  | { readonly kind: 'named'; readonly stores: readonly PlatformStoreRef[]; readonly more: boolean };

export interface ReleaseChange {
  readonly from: ModuleReleaseState;
  readonly to: ModuleReleaseState;
  /** The saved list, as far as it has been loaded. */
  readonly saved: readonly PlatformStoreRef[];
  /** False when the saved list has pages nobody has loaded, or failed to load. */
  readonly savedComplete: boolean;
  readonly added: readonly PlatformStoreRef[];
  readonly removed: readonly PlatformStoreRef[];
}

export interface ReleaseImpact {
  readonly losing: AffectedStores;
  readonly gaining: AffectedStores;
}

const NONE: AffectedStores = { kind: 'none' };

function named(stores: readonly PlatformStoreRef[], more: boolean): AffectedStores {
  return stores.length === 0 && !more ? NONE : { kind: 'named', stores, more };
}

/** The list as it will stand once the pending additions and removals are saved. */
export function resultingStores(change: ReleaseChange): readonly PlatformStoreRef[] {
  const removed = new Set(change.removed.map((store) => store.storeId));
  const kept = change.saved.filter((store) => !removed.has(store.storeId));
  const present = new Set(kept.map((store) => store.storeId));
  return [...kept, ...change.added.filter((store) => !present.has(store.storeId))];
}

export function releaseImpact(change: ReleaseChange): ReleaseImpact {
  const { from, to, saved, savedComplete, added, removed } = change;
  const more = !savedComplete;

  if (from === to) {
    return to === 'selected'
      ? { losing: named(removed, false), gaining: named(added, false) }
      : { losing: NONE, gaining: NONE };
  }

  if (to === 'off') {
    return { losing: from === 'public' ? { kind: 'all' } : named(saved, more), gaining: NONE };
  }

  if (to === 'public') {
    return {
      losing: NONE,
      gaining:
        from === 'off' || (saved.length === 0 && !more)
          ? { kind: 'all' }
          : { kind: 'allExcept', stores: saved, more },
    };
  }

  const result = resultingStores(change);
  if (from === 'off') return { losing: NONE, gaining: named(result, more) };
  return {
    losing:
      result.length === 0 && !more ? { kind: 'all' } : { kind: 'allExcept', stores: result, more },
    gaining: NONE,
  };
}

/** Case- and accent-insensitive, so `telechargement` finds `Téléchargement`. */
function folded(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function filterModules(
  modules: readonly PlatformModuleStateDto[],
  query: string,
  state: ModuleReleaseState | null,
): readonly PlatformModuleStateDto[] {
  const wanted = folded(query.trim());
  return modules.filter(
    (module) =>
      (state === null || module.releaseState === state) &&
      (wanted === '' ||
        [module.label, module.moduleId, module.description].some((text) =>
          folded(text ?? '').includes(wanted),
        )),
  );
}
