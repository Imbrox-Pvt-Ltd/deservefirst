/**
 * Web · lib/settings-sections.ts
 * Which settings rows a store has: the ones that open something.
 *
 * A row is there when its screen exists or a module the store has puts fields
 * in it. The menu can name more than that, and a row that opens nothing is a
 * promise to somebody looking for the feature.
 * Layer: web/lib.
 */

import { SETTINGS_NAV, SETTINGS_ORG_NAV } from '@deservefirst/contracts';

import type { SettingDto } from './types';

/** Sections with a component of their own, whatever modules declare. */
const WITH_A_SCREEN = new Set([
  'general', 'languages', 'locations', 'custom_data', 'shipping', 'payments', 'notifications',
  'organization-account', 'apps', 'billing', 'domains', 'policies', 'privacy', 'customer_events',
]);

/** Fields of modules this store has. `core` is the platform's own. */
export const availableSettings = (
  declared: readonly SettingDto[],
  available: ReadonlySet<string>,
): SettingDto[] =>
  declared.filter((field) => field.moduleId === 'core' || available.has(field.moduleId));

export function hiddenSettingsSections(
  fields: readonly SettingDto[],
  available: ReadonlySet<string>,
  /** Null when this seat may not see the organization. */
  organizationId: string | null,
): string[] {
  const filled = new Set(fields.map((field) => field.group.toLowerCase()));
  const hidden = SETTINGS_NAV.filter(
    (row) =>
      (row.modules && !row.modules.some((id) => available.has(id))) ||
      !(WITH_A_SCREEN.has(row.id) || filled.has(row.id)),
  ).map((row) => row.id);
  return organizationId ? hidden : [...hidden, 'organization-details', 'organization-account/security', 'network-policies'];
}

/** Whether an address under settings names a section this store has. */
export const isSettingsSection = (section: string, hidden: readonly string[]): boolean =>
  !hidden.includes(section) &&
  (SETTINGS_ORG_NAV.some((row) => row.id === section && row.id !== 'organization-details') || SETTINGS_NAV.some((row) => row.id === section));
