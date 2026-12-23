/**
 * Core · platform-state/module-release.ts
 * The rules of a module release, with no database in them.
 *
 * A module is `off`, released to `selected` stores, or `public`. Everything
 * that decides whether one of those may become another lives here, apart from
 * the service that stores the answer, so the rules can be read — and tested —
 * without a table in sight.
 * Layer: core.
 */

export const RELEASE_STATES = ['off', 'selected', 'public'] as const;
export type ReleaseState = (typeof RELEASE_STATES)[number];

export const isReleaseState = (value: unknown): value is ReleaseState =>
  RELEASE_STATES.includes(value as ReleaseState);

/**
 * Modules with no switch.
 *
 * Every one of these is something the switch itself stands on: `platform` owns
 * the routes that would turn it back on, and `auth` is how the operator proves
 * they may. `core` is not a registered module, but manifests name it as a
 * dependency, so it is listed for whoever asks about it by name.
 */
const ALWAYS_ON: ReadonlyMap<string, string> = new Map([
  ['core', 'Every module is built on it.'],
  ['platform', 'This is the module that turns modules on and off.'],
  ['auth', 'Nobody could sign in without it, including to turn it back on.'],
]);

export const isSwitchable = (moduleId: string): boolean => !ALWAYS_ON.has(moduleId);

/** Why a module has no switch; null when it has one. */
export const notSwitchableBecause = (moduleId: string): string | null =>
  ALWAYS_ON.get(moduleId) ?? null;

export interface Release {
  readonly state: ReleaseState;
  /** The allow-list. Kept in every state; it only decides access in `selected`. */
  readonly stores: ReadonlySet<string>;
}

/** Whether one store has the module under this release. */
export function reaches(release: Release, storeId: string): boolean {
  if (release.state === 'selected') return release.stores.has(storeId);
  return release.state === 'public';
}

/**
 * Whether every store that has `dependent` also has `dependency`.
 *
 * The whole of dependency safety is this one question. A dependent that is off
 * strands nobody; one that is public needs a public dependency; one released to
 * a few stores needs its dependency in at least those stores.
 */
export function covers(dependency: Release, dependent: Release): boolean {
  if (dependent.state === 'off' || dependency.state === 'public') return true;
  if (dependent.state === 'public') return false;
  return [...dependent.stores].every((storeId) => reaches(dependency, storeId));
}

export type ModuleRefusal =
  | 'module.release.notSwitchable'
  | 'module.release.reasonRequired'
  | 'module.release.stateInvalid'
  | 'module.release.unknownModule'
  | 'module.release.requiredBy'
  | 'module.release.requires'
  | 'module.release.storeRequiredBy'
  | 'module.release.storeRequires'
  | 'module.release.unknownStores'
  | 'module.release.storeListInvalid'
  | 'module.release.offEverywhere'
  | 'module.release.notReleasedHere'
  | 'module.release.versionInvalid'
  | 'module.release.conflict';

/**
 * A refused change.
 *
 * `message` is the operator's sentence for a log and for a client that knows no
 * keys; `reason` and `params` are what a screen translates (§4.9.4 / R32).
 */
export class ModuleStateError extends Error {
  /** 409 when somebody else changed it first, which reloading resolves. */
  readonly status: 409 | 422;
  constructor(
    message: string,
    readonly reason?: ModuleRefusal,
    readonly params?: Readonly<Record<string, string | number>>,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'ModuleStateError';
    this.status = reason === 'module.release.conflict' ? 409 : 422;
  }
}

/**
 * The modules behind a hand-registered route, by its path under the version.
 *
 * Only routes no controller owns are listed; a controller's module id already
 * gates its own. A partner's app routes answer for two modules: `apps` holds
 * the records and `developer` is the dashboard they are built from, so either
 * switch closes them. `distribution` has no API route, only screens: the
 * partner's module list is what closes those. Operator routes under `/platform` are deliberately absent:
 * they are how a module is turned back on.
 */
export function modulesBehind(path: string): readonly string[] {
  if (/^\/partners\/[^/]+\/apps\/[^/]+\/functions(\/|$)/.test(path)) return ['apps', 'developer', 'functions'];
  if (/^\/partners\/[^/]+\/(apps|versions)(\/|$)/.test(path)) return ['apps', 'developer'];
  if (/^\/(oauth|apps)\//.test(path)) return ['apps'];
  if (/^\/functions\//.test(path)) return ['functions'];
  if (/^\/billing\//.test(path)) return ['billing', 'apps'];
  return [];
}
