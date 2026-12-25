/**
 * API · activity-sources.ts
 * Whose histories the store's activity log reads, and who may read each.
 *
 * Taken from what the modules declare: the table, the names of a record and the
 * right to see it. A kind no module here declares is left out of the log.
 * Layer: composition.
 */

import { ACTIVITY_KINDS, type ActivityKind } from '@deservefirst/contracts';

import { snakeCase } from './core/entity-toolkit/column-mapping';
import { resolveToolkit } from './core/entity-toolkit/toolkit';
import type { GuardedSource } from './core/activity';
import type { ModuleRegistry } from './core/module-registry/registry';

/** Two that no list of records shows, so no resource says who may see them. */
const OWN: Readonly<Partial<Record<ActivityKind, GuardedSource>>> = {
  Store: { kind: 'Store', table: 'stores', titles: ['name'], isStore: true, permission: 'store.settings.read', moduleId: 'auth' },
  MetafieldDefinition: {
    kind: 'MetafieldDefinition', table: 'metafield_definitions', titles: ['name'],
    permission: 'content.definitions.manage', moduleId: 'content',
  },
};
const TITLES = ['title', 'name', 'displayName', 'reference', 'handle'];

export function activitySourcesFrom(
  registry: Pick<ModuleRegistry, 'enabled' | 'resources'>,
): readonly GuardedSource[] {
  const entities = registry.enabled().flatMap(({ manifest }) => manifest.entities ?? []);
  const resources = registry.resources();
  return ACTIVITY_KINDS.flatMap((kind) => {
    if (OWN[kind]) return [OWN[kind]];
    const entity = entities.find(({ name }) => name === kind);
    const resource = resources.find(({ item }) => item.entity === kind);
    if (!entity || !resource || (entity.scope ?? 'store') !== 'store') return [];
    const toolkit = resolveToolkit(entity);
    if (!toolkit.timeline || !toolkit.softDelete) return [];
    return [{
      kind,
      table: entity.tableName,
      titles: TITLES.filter((title) => resource.item.fields.some(({ name }) => name === title)).map(snakeCase),
      permission: resource.item.permissions.read,
      moduleId: resource.moduleId,
    }];
  });
}
