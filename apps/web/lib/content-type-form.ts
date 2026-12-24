/**
 * Web · lib/content-type-form.ts
 * A content type's settings, as its form holds them.
 * Layer: web/lib (pure).
 */

import {
  FIELD_IDENTIFIER, fieldKeyFrom, freeTypeName, holdsEntries, isListKind, pointsAt, typeAddressFrom, type ContentTypeSettings, type FieldRuleName,
} from '@deservefirst/contracts';

import type { MetaobjectFieldDto } from './types';

/** `Recettes d’été` becomes `recettes-d-ete`, so nobody has to invent an address. */
export const addressFrom = typeAddressFrom;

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

/** A field of a type that is not saved yet. `ownKey` once somebody typed the key themselves. */
export interface NewFieldRow extends FieldRow {
  readonly ownKey: boolean;
}

/** A key made from a name, free of those in use. A name no key can be made from gets a plain one. */
export const keyFor = (name: string, instead: string, taken: readonly string[]): string =>
  name.trim() === '' ? '' : freeTypeName(fieldKeyFrom(name) || instead, taken);

/** Every row with its key: its own, or one made from its name that no other row has. */
export function withKeys(rows: readonly NewFieldRow[]): readonly NewFieldRow[] {
  const taken = rows.filter(({ ownKey }) => ownKey).map(({ field }) => field.key);
  return rows.map((row) => {
    if (row.ownKey) return row;
    const key = keyFor(row.field.name, 'field', taken);
    taken.push(key);
    return { ...row, field: { ...row.field, key } };
  });
}

/** The first field that can name an entry. */
export const namingKey = (rows: readonly FieldRow[]): string | null =>
  rows.find(({ field: { type } }) => canName(type))?.field.key ?? null;

/** Why a new type cannot be saved yet, as a key of the catalogue. The API asks all of it again. */
export function whyNot(
  { name, type, taken, rows }: { readonly name: string; readonly type: string; readonly taken: readonly string[]; readonly rows: readonly FieldRow[] },
): { readonly reason: string; readonly params?: Readonly<Record<string, string | number>> } | null {
  if (name.trim() === '') return { reason: 'newType.why.name' };
  if (!FIELD_IDENTIFIER.test(type)) return { reason: 'content.error.typeKey' };
  if (taken.includes(type)) return { reason: 'content.error.typeTaken', params: { type } };
  const seen = new Set<string>();
  for (const [at, { field }] of rows.entries()) {
    if (field.name.trim() === '') return { reason: 'newType.why.field', params: { position: at + 1 } };
    if (!FIELD_IDENTIFIER.test(field.key)) return { reason: 'content.error.fieldKey', params: { key: field.key } };
    if (seen.has(field.key)) return { reason: 'content.error.fieldRepeated', params: { key: field.key } };
    seen.add(field.key);
    if (holdsEntries(field.type) && !field.contentTypeId) return { reason: 'content.error.fieldContentType', params: { field: field.name } };
  }
  return null;
}

/**
 * A field named somewhere else, such as the one that names entries, after the
 * rows changed. Its key follows a rename; one that is only taken off the form
 * keeps its key, because it can still be put back.
 */
export function followKey(key: string | null, before: readonly FieldRow[], after: readonly FieldRow[]): string | null {
  const was = before.find(({ field }) => field.key === key);
  if (!was) return key;
  return after.find(({ row }) => row === was.row)?.field.key ?? (was.saved ? key : null);
}

/** The same, for every setting that names a field. */
export const followKeys = (
  settings: ContentTypeSettings, before: readonly FieldRow[], after: readonly FieldRow[],
): ContentTypeSettings => ({
  ...settings,
  seoTitleKey: followKey(settings.seoTitleKey, before, after),
  seoDescriptionKey: followKey(settings.seoDescriptionKey, before, after),
  thumbnailKey: followKey(settings.thumbnailKey, before, after),
});

/** Whether a field's value can name an entry. */
export const canName = (type: string): boolean => pointsAt(type) === null && !isListKind(type);
