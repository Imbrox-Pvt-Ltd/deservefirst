/**
 * Web · lib/content-type-form.ts
 * A content type's settings, as its form holds them.
 * Layer: web/lib (pure).
 */

import { CONTENT_TYPE_LIMITS, type ContentTypeSettings, type FieldRuleName } from '@deservefirst/contracts';

import type { MetaobjectFieldDto } from './types';

/** `Recettes d’été` becomes `recettes-d-ete`, so nobody has to invent an address. */
export const addressFrom = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, CONTENT_TYPE_LIMITS.address)
    .replace(/^-+|-+$/g, '');

/** What a save sends: the settings that differ, or nothing. */
export function settingsPatch(
  saved: ContentTypeSettings,
  form: ContentTypeSettings,
): { settings?: Partial<ContentTypeSettings> } {
  const changed = Object.entries(form).filter(([name, value]) => saved[name as keyof ContentTypeSettings] !== value);
  return changed.length === 0 ? {} : { settings: Object.fromEntries(changed) };
}

/**
 * A field on the type's screen. `row` stays the same while its key is typed;
 * one that is stored is known by its key, which cannot change.
 */
export interface FieldRow {
  readonly row: string;
  readonly saved: boolean;
  readonly field: MetaobjectFieldDto;
}

export const savedRow = (field: MetaobjectFieldDto): FieldRow => ({ row: `saved:${field.key}`, saved: true, field });
export const newRow = (at: number): Omit<FieldRow, 'field'> => ({ row: `new:${at}`, saved: false });
export const isSavedRow = ({ saved, field }: FieldRow, key: string): boolean => saved && field.key === key;

/** Where the API says a refusal belongs. */
export const settingPlace = (setting: keyof ContentTypeSettings): string => `settings.${setting}`;
export const rulePlace = (key: string, rule: FieldRuleName): string => `fields.${key}.rules.${rule}`;
