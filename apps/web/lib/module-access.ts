/**
 * Web · lib/module-access.ts
 * Which modules the open store has. Read once per request, by the shell and by
 * any screen that offers something a module provides.
 * Layer: web/lib.
 */

import { cache } from 'react';

import type { StoreModuleAccess } from '@deservefirst/contracts';

import { apiFetch } from './api';

/** The modules a store opened now would have. Empty when it cannot be read. */
export async function newStoreModules(): Promise<readonly string[]> {
  try {
    return (await apiFetch<readonly string[]>('/platform/new-store-modules')).data;
  } catch {
    return [];
  }
}

/** Throws when there is no answer, for a screen that must not take that for "has none". */
export const readModuleAccess = cache(
  async (): Promise<readonly StoreModuleAccess[]> =>
    (await apiFetch<readonly StoreModuleAccess[]>('/platform/module-access')).data,
);

/** Empty when it cannot be read, so nothing is offered that might not be there. */
export const moduleAccess = (): Promise<readonly StoreModuleAccess[]> => readModuleAccess().catch(() => []);
