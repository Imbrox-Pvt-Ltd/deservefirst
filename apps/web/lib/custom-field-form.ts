/**
 * Web · lib/custom-field-form.ts
 * The store's own fields, as an editor's form holds them.
 *
 * A field left empty is not in the form at all, so clearing one and never
 * having filled it look the same, and only what differs from the saved record
 * is sent. Numbers are held as they were typed: half a number is not an error
 * until somebody saves it.
 * Layer: web/lib (pure).
 */

import { holdsEntries, type CustomFieldDefinition } from '@deservefirst/contracts';

export type FieldValues = Readonly<Record<string, unknown>>;

export interface EntryChoice {
  readonly id: string;
  readonly name: string;
  readonly status: 'draft' | 'published';
}

export interface FileChoice {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly alt: string;
  readonly mimeType: string;
}

/** What the things a record points at are called. */
export interface EntryNames {
  readonly entries: readonly EntryChoice[];
  readonly files: readonly FileChoice[];
}

/** What the API answers for one record: its fields, their values, and what they point at. */
export interface FieldFormData extends EntryNames {
  readonly definitions: readonly CustomFieldDefinition[];
  readonly values: FieldValues;
}

export const fieldName = (field: Pick<CustomFieldDefinition, 'namespace' | 'key'>): string =>
  `${field.namespace}.${field.key}`;

const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** In name order, so a field emptied and filled again is not a change. */
const ordered = (entries: readonly (readonly [string, unknown])[]): FieldValues =>
  Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1)));

/** Saved values, as the form holds them. */
export function fieldForm(values: FieldValues | undefined): FieldValues {
  return ordered(
    Object.entries(values ?? {})
      .filter(([, value]) => !isEmpty(value))
      .map(([name, value]) => [name, typeof value === 'number' ? String(value) : value]),
  );
}

/** The form with one field changed; empty takes it out. */
export function withField(form: FieldValues, name: string, value: unknown): FieldValues {
  const { [name]: _before, ...rest } = form;
  return ordered(Object.entries(isEmpty(value) ? rest : { ...rest, [name]: value }));
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A value with its parts in name order: a database may give them back in its own. */
const settled = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(settled)
    : typeof value === 'object' && value !== null
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, part]) => [key, settled(part)]))
      : value;

export const sameValues = (a: FieldValues, b: FieldValues): boolean => same(settled(a), settled(b));

/** What a save sends: the fields that changed, null for one that was emptied. */
export function fieldsPatch(base: FieldValues, form: FieldValues): { fields?: FieldValues } {
  const changed = [...new Set([...Object.keys(base), ...Object.keys(form)])].filter(
    (name) => !same(base[name], form[name]),
  );
  return changed.length === 0
    ? {}
    : { fields: Object.fromEntries(changed.map((name) => [name, form[name] ?? null])) };
}

/** Ids a value names, in order, for a field that points at entries. */
export const entryIds = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.map(String) : typeof value === 'string' && value !== '' ? [value] : [];

/** One line per filled field, for somebody choosing between saved versions. */
export function fieldLines(
  data:
    | (EntryNames & { readonly definitions: readonly Pick<CustomFieldDefinition, 'namespace' | 'key' | 'name' | 'type'>[] })
    | null
    | undefined,
  values: FieldValues | undefined,
  words: { readonly yes: string; readonly no: string; readonly missing: string },
): readonly string[] {
  if (!data || !values) return [];
  return data.definitions.flatMap((field) => {
    const value = values[fieldName(field)];
    if (isEmpty(value)) return [];
    const text =
      typeof value === 'boolean'
        ? value ? words.yes : words.no
        : holdsEntries(field.type)
          ? entryIds(value).map((id) => data.entries.find((entry) => entry.id === id)?.name ?? words.missing).join(', ')
          : field.type === 'file_reference'
            ? (data.files.find((file) => file.id === value)?.name ?? words.missing)
            : String(value);
    return [`${field.name}: ${text}`];
  });
}
