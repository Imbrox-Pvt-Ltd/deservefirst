/**
 * Contracts · navigation-access.ts
 * Which module an admin address belongs to, and whether the store has it.
 *
 * The rail hides what a store lacks; a bookmark or a pasted link still arrives.
 * This is how the shell tells "not available for this store" from "no such
 * page" before a screen has tried, and failed, to load.
 * Layer: contracts (pure functions; no React, no I/O).
 */

import { SETTINGS_NAV, SETTINGS_ORG_NAV, coreNavigation, type NavItem, type SettingsNavRow } from './navigation';
import { settingsPaths } from './urls';

export interface StoreModuleAccess {
  readonly id: string;
  readonly available: boolean;
  /** Screens the module declares, as templates: `/store/:handle/pages/:id`. */
  readonly routes: readonly string[];
}

/** `GET /partners/:partnerId/module-access`: the same, for the partner area. */
export interface PartnerModuleAccess {
  readonly id: string;
  readonly available: boolean;
  /**
   * Screens the module owns, as templates: `/partners/:partnerId/payouts`,
   * `/dashboard/:orgId/apps`. Each stands for the addresses below it too.
   */
  readonly routes: readonly string[];
  /** Why not, as the API's refusals say it. Null when it is available. */
  readonly reason: {
    readonly key: string;
    readonly params: Readonly<Record<string, string>>;
  } | null;
}

export interface UnavailableScreen {
  /** The rail's own words for it; null when no row stands for this address. */
  readonly label: string | null;
  readonly labelKey: string | null;
}

export function availableModuleIds(access: readonly StoreModuleAccess[]): ReadonlySet<string> {
  return new Set(access.filter((entry) => entry.available).map((entry) => entry.id));
}

/** Settings rows that would only refuse this person. The organisation's rows included. */
export function closedSettings(permissions: readonly string[]): string[] {
  return [...SETTINGS_ORG_NAV, ...SETTINGS_NAV]
    .filter((row) => !row.permissions.some((key) => permissions.includes(key)))
    .map((row) => row.id);
}

/**
 * Where Settings leads for this person: General, or the first section they have.
 * Null when there is none, and then the rail offers no Settings at all.
 */
export function settingsEntry(
  handle: string,
  permissions: readonly string[],
  available: ReadonlySet<string>,
): string | null {
  const closed = new Set(closedSettings(permissions));
  // The store's own rows first: Organization leaves the store.
  const row = [...SETTINGS_NAV, ...SETTINGS_ORG_NAV].find(
    (entry) => !closed.has(entry.id) && (entry.modules?.some((id) => available.has(id)) ?? true),
  );
  return row ? `${settingsPaths.root(handle)}/${row.id}` : null;
}

interface Owner {
  /** How many segments were matched word for word; the closest claim wins. */
  readonly score: number;
  readonly modules: readonly string[];
  readonly row: Pick<NavItem, 'label' | 'labelKey'> | null;
}

/** Null when the store has the screen, or when nothing claims the address. */
export function unavailableScreen(
  handle: string,
  pathname: string,
  access: readonly StoreModuleAccess[],
): UnavailableScreen | null {
  const path = segmentsOf(pathname);
  const rows = rowOwners(handle, path);
  const routes = access.flatMap((entry) =>
    entry.routes.flatMap((route): Owner[] => {
      const score = templateScore(segmentsOf(route.replace(':handle', handle)), path);
      return score === null ? [] : [{ score, modules: [entry.id], row: null }];
    }),
  );
  const closest = (owners: readonly Owner[]): Owner | null =>
    owners.reduce<Owner | null>((best, next) => (best && best.score >= next.score ? best : next), null);

  const row = closest(rows);
  // Rows first, so a tie goes to the rail's own claim.
  const owner = closest([...rows, ...routes]);
  if (!owner || owner.modules.length === 0) return null;

  // A module this install does not have at all has its own explanation.
  const known = access.filter((entry) => owner.modules.includes(entry.id));
  if (known.length === 0 || known.some((entry) => entry.available)) return null;
  return { label: row?.row?.label ?? null, labelKey: row?.row?.labelKey ?? null };
}

function rowOwners(handle: string, path: readonly string[]): Owner[] {
  const items = coreNavigation(handle).flatMap((section) =>
    section.items.flatMap((item) => [...(item.container ? [] : [item]), ...(item.children ?? [])]),
  );
  const claims: { at: string; row: NavItem | SettingsNavRow }[] = [
    ...items.flatMap((item) => [item.path, ...(item.alsoAt ?? [])].map((at) => ({ at, row: item }))),
    ...SETTINGS_NAV.map((row) => ({ at: `${settingsPaths.root(handle)}/${row.id}`, row })),
  ];
  const root = segmentsOf(`/store/${handle}`).length;
  return claims.flatMap(({ at, row }) => {
    const claimed = segmentsOf(at);
    // Home is the prefix of every address, so it claims only its own.
    if (claimed.length === root && path.length !== root) return [];
    if (!claimed.every((segment, index) => segment === path[index])) return [];
    return [{ score: claimed.length, modules: row.modules ?? [], row }];
  });
}

function segmentsOf(path: string): readonly string[] {
  return path.split(/[?#]/, 1)[0]!.split('/').filter(Boolean);
}

function templateScore(template: readonly string[], path: readonly string[]): number | null {
  if (template.length !== path.length) return null;
  let score = 0;
  for (const [index, segment] of template.entries()) {
    if (segment.startsWith(':')) continue;
    if (segment !== path[index]) return null;
    score += 1;
  }
  return score;
}
