/**
 * Web · lib/shell-modules.ts
 * Whether the module behind a partner or developer screen is switched off.
 *
 * Some of these screens ask the API for nothing, so no refusal can tell them.
 * They ask this instead, before they open as if nothing had happened.
 * Layer: web/lib.
 */

import { apiFetch } from './api';

type ModuleAccess = readonly { readonly id: string; readonly available: boolean }[];

/**
 * Which modules are known to be on for an organization, and which to be off.
 * Neither when it cannot be read: a link into something that is off is worse
 * than a missing one, and "switched off" is only said when it is known.
 */
export async function partnerModules(
  partnerId: string,
): Promise<{ readonly on: readonly string[]; readonly off: readonly string[] }> {
  try {
    const { data } = await apiFetch<ModuleAccess>(`/partners/${encodeURIComponent(partnerId)}/module-access`);
    const ids = (available: boolean) => data.filter((module) => module.available === available).map((module) => module.id);
    return { on: ids(true), off: ids(false) };
  } catch {
    return { on: [], off: [] };
  }
}

/** False when it cannot be read: "switched off" is only said when it is known. */
export async function moduleIsOff(partnerId: string, ...moduleIds: string[]): Promise<boolean> {
  try {
    const { data } = await apiFetch<ModuleAccess>(
      `/partners/${encodeURIComponent(partnerId)}/module-access`,
    );
    return data.some((module) => moduleIds.includes(module.id) && !module.available);
  } catch {
    return false;
  }
}
