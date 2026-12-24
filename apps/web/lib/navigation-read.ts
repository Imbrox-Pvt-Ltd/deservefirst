/**
 * Web · lib/navigation-read.ts
 * What the store's menu is made of: the modules' own rows, and which modules
 * the store has. Without either the menu shrinks to Home, so both or neither.
 * Layer: web/lib (server).
 */

import type { StoreModuleAccess } from '@deservefirst/contracts';

import { apiFetch } from './api';
import type { NavigationDto } from './types';

export interface StoreNavigation {
  readonly contributed: readonly NavigationDto[];
  readonly access: readonly StoreModuleAccess[];
}

/** Throws when either has no answer. `shell=store`: the API sends no other shell's rows. */
export async function storeNavigation(): Promise<StoreNavigation> {
  const [contributed, access] = await Promise.all([
    apiFetch<NavigationDto[]>('/platform/navigation?shell=store'),
    apiFetch<readonly StoreModuleAccess[]>('/platform/module-access'),
  ]);
  return { contributed: contributed.data, access: access.data };
}
