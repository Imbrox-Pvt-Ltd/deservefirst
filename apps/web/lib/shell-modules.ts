/**
 * Web · lib/shell-modules.ts
 * Whether the module behind a partner or developer screen is switched off.
 *
 * Some of these screens ask the API for nothing, so no refusal can tell them.
 * They ask this instead, before they open as if nothing had happened.
 * Layer: web/lib.
 */

import { apiFetch } from './api';

/** False when it cannot be read: "switched off" is only said when it is known. */
export async function moduleIsOff(partnerId: string, ...moduleIds: string[]): Promise<boolean> {
  try {
    const { data } = await apiFetch<readonly { readonly id: string; readonly available: boolean }[]>(
      `/partners/${encodeURIComponent(partnerId)}/module-access`,
    );
    return data.some((module) => moduleIds.includes(module.id) && !module.available);
  } catch {
    return false;
  }
}
