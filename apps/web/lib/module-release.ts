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

/** Other modules that have to change before this change can be saved. */
export interface ReleaseBlocker {
  /** The API's own refusal, so the page and the server say one thing. */
  readonly message: 'module.release.requires' | 'module.release.requiredBy';
  readonly moduleIds: readonly string[];
}

const RANK: Record<ModuleReleaseState, number> = { off: 0, selected: 1, public: 2 };

/**
 * What the server is certain to refuse, known before anything is sent.
 *
 * Only from the states. When two modules are both released to selected stores,
 * whether one list covers the other is the server's to say, and nothing is said
 * here.
 */
export function releaseBlocker(
  module: PlatformModuleStateDto,
  to: ModuleReleaseState,
  modules: ReadonlyMap<string, PlatformModuleStateDto>,
): ReleaseBlocker | null {
  const from = module.releaseState;
  const all = (ids: readonly string[], blocks: (other: PlatformModuleStateDto) => boolean) =>
    ids.filter((id) => {
      const other = modules.get(id);
      return other !== undefined && blocks(other);
    });

  if (RANK[to] > RANK[from]) {
    const moduleIds = all(
      module.dependsOn,
      (other) => other.releaseState === 'off' || (other.releaseState === 'selected' && to === 'public'),
    );
    return moduleIds.length > 0 ? { message: 'module.release.requires', moduleIds } : null;
  }
  if (RANK[to] < RANK[from]) {
    const moduleIds = all(module.requiredBy, (other) =>
      to === 'selected'
        ? other.releaseState === 'public'
        : other.releaseState === 'public' || (other.releaseState === 'selected' && other.storeCount > 0),
    );
    return moduleIds.length > 0 ? { message: 'module.release.requiredBy', moduleIds } : null;
  }
  return null;
}

/** The parts of a refusal that name modules, by id, one or several. */
const MODULE_PARAMS = ['module', 'dependents', 'dependencies'];

/**
 * A refusal with modules called what the operator calls them.
 *
 * The API reasons in ids and answers in them; every other word on the screen is
 * a label. An id with no label is left as it is, which is still true.
 */
export function nameModules<
  T extends {
    readonly message: string;
    readonly messageValues?: Readonly<Record<string, string | number>>;
  },
>(failure: T, labels: ReadonlyMap<string, string>): T {
  if (!failure.messageValues || !failure.message.startsWith('module.release.')) return failure;
  const named = Object.entries(failure.messageValues).map(([key, value]) => [
    key,
    MODULE_PARAMS.includes(key)
      ? String(value)
          .split(', ')
          .map((id) => labels.get(id) ?? id)
          .join(', ')
      : value,
  ]);
  return { ...failure, messageValues: Object.fromEntries(named) };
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

/** What an operator changed on one module. */
export interface ReleaseEdit {
  /** Absent when only the list changed. */
  readonly state?: { readonly releaseState: ModuleReleaseState; readonly reason?: string };
  /** The version on the operator's screen when they began. */
  readonly expectedVersion: number | undefined;
  readonly add: readonly string[];
  readonly remove: readonly string[];
}

export type ReleaseOutcome =
  | { readonly ok: true; readonly version: number | undefined }
  | {
      readonly ok: false;
      readonly cause: unknown;
      readonly storesSaved: boolean;
      /** Somebody else's change landed first, and this one was not applied. */
      readonly conflict: boolean;
      readonly version: number | undefined;
    };

/**
 * The module's version after a write. The state endpoint has answered with the
 * whole overview, the list endpoint with the one module; either is read here.
 */
function versionIn(data: unknown, moduleId: string): number | undefined {
  const rows = (Array.isArray(data) ? data : [data]) as readonly {
    readonly moduleId?: string;
    readonly version?: number;
  }[];
  return rows.find((row) => row?.moduleId === moduleId)?.version;
}

/**
 * Two endpoints stand behind one Save button, so the order is chosen for the
 * stores rather than for the code: the LIST is written before the state. Going
 * from public to selected the other way round would take the module away from
 * stores that are about to be named, for as long as the second call takes.
 *
 * Both writes carry the version the operator was looking at, and the first one
 * moves it, so the second sends the version the first came back with. Sending the
 * original twice would make this screen lose a race against itself.
 *
 * A failure between the two is reported as what it is. `storesSaved` lets the
 * screen say the list was kept and the release state was not, instead of "that
 * did not work" over a change that half did.
 */
export async function saveRelease(
  put: (path: string, body: Readonly<Record<string, unknown>>) => Promise<unknown>,
  moduleId: string,
  input: ReleaseEdit,
): Promise<ReleaseOutcome> {
  const path = `/platform/module-states/${encodeURIComponent(moduleId)}`;
  let storesSaved = false;
  let version = input.expectedVersion;

  try {
    if (input.add.length > 0 || input.remove.length > 0) {
      const saved = await put(`${path}/stores`, {
        add: input.add,
        remove: input.remove,
        expectedVersion: version,
      });
      storesSaved = true;
      version = versionIn(saved, moduleId);
    }
    if (input.state) {
      version = versionIn(await put(path, { ...input.state, expectedVersion: version }), moduleId);
    }
    return { ok: true, version };
  } catch (cause) {
    const conflict = (cause as { status?: number } | null)?.status === 409;
    return { ok: false, cause, storesSaved, conflict, version };
  }
}
