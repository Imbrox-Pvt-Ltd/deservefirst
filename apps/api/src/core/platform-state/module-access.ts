/**
 * Core · platform-state/module-access.ts
 * Which modules the current store has, and the admin screens each one owns.
 *
 * The admin builds its rail from this and explains a direct URL with it. The
 * screens come from the manifests, so a new module is covered the day it is
 * declared. Any seat in the store may read it: it says what the shop has, not
 * what the person may do.
 * Layer: core.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { ModuleRegistry } from '../module-registry/registry';

export interface ModuleAccess {
  readonly id: string;
  readonly available: boolean;
  /** Admin screens as declared, `:handle` and all. */
  readonly routes: readonly string[];
}

export async function moduleAccessFor(
  registry: ModuleRegistry,
  storeId: StoreId,
  /** Every reason a request to the module could be refused for the store. */
  has: (storeId: StoreId, moduleId: string) => Promise<boolean>,
): Promise<readonly ModuleAccess[]> {
  return Promise.all(
    registry.all().map(async ({ manifest, enabled }) => ({
      id: manifest.id,
      available: enabled && (await has(storeId, manifest.id)),
      routes: (manifest.routes ?? [])
        .map((route) => route.path)
        .filter((path) => path.startsWith('/store/:handle')),
    })),
  );
}
