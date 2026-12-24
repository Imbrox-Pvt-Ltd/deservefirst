/**
 * Core · platform-state/module-access.ts
 * Which modules the current store or partner has, and the screens each one owns.
 *
 * The admin builds its rail from this and explains a direct URL with it. The
 * screens come from the manifests, so a new module is covered the day it is
 * declared. Any seat in the store may read it: it says what the shop has, not
 * what the person may do.
 * Layer: core.
 */

import type { PartnerModuleAccess, SettingDeclaration, StoreId } from '@deservefirst/contracts';

import type { ModuleRegistry } from '../module-registry/registry';
import type { ModuleAvailability } from './module-state.service';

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

/**
 * An availability as the store itself may read it.
 *
 * What an operator wrote when they turned a module off is a note to other
 * operators: an incident, a customer, a date nobody has announced. The store is
 * told that the module is not there, and at which level, and no more.
 */
export function availabilityForStore(answer: ModuleAvailability): ModuleAvailability {
  if (answer.available || answer.blockedBy === 'store') return answer;
  return { ...answer, reason: 'Not available to this store.' };
}

/**
 * The settings of the modules a store has, as its settings screen draws them.
 *
 * Field by field, so what is added to a declaration later stays here until
 * somebody decides that a store may read it. A module the store does not have is
 * not named: that one exists, or is being prepared, is the operator's to tell.
 */
export function settingsForStore(
  declared: readonly { readonly moduleId: string; readonly item: SettingDeclaration }[],
  access: readonly ModuleAccess[],
) {
  const has = new Set(access.filter((entry) => entry.available).map((entry) => entry.id));
  return declared
    .filter(({ moduleId, item }) => has.has(moduleId) && item.scope === 'store')
    .map(({ moduleId, item }) => ({
      moduleId,
      key: item.key,
      label: item.label,
      description: item.description,
      group: item.group,
      section: item.section,
      kind: item.kind,
      scope: item.scope,
      defaultValue: item.defaultValue,
      options: item.options,
    }));
}

const PARTNER_SCREENS = ['/partners/:partnerId/', '/dashboard/:orgId/'];

/**
 * The same for the partner area, which belongs to no store.
 *
 * Some of its screens ask the API for nothing, so no request exists to refuse.
 * This is what they ask instead, and the reason is the one a refused request
 * carries, so both kinds of screen say the same thing.
 */
export async function partnerModuleAccess(
  registry: ModuleRegistry,
  has: (moduleId: string) => Promise<boolean>,
): Promise<readonly PartnerModuleAccess[]> {
  return Promise.all(
    registry.all().map(async ({ manifest, enabled }) => {
      const available = enabled && (await has(manifest.id));
      return {
        id: manifest.id,
        available,
        routes: (manifest.routes ?? [])
          .map((route) => route.path)
          .filter((path) => PARTNER_SCREENS.some((prefix) => path.startsWith(prefix))),
        reason: available
          ? null
          : { key: 'access.denied.moduleDisabledPlatform', params: { module: manifest.id } },
      };
    }),
  );
}
