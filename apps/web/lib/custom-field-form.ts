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

import {
  isListKind, pointsAt, referencesIn, type CustomFieldDefinition, type FieldReference, type ReferenceKind,
} from '@deservefirst/contracts';

export type FieldValues = Readonly<Record<string, unknown>>;

/** Something a field can point at, by name: an entry, a page, a post or a blog. */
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
  /** The pages, posts and blogs they point at. */
  readonly records?: readonly EntryChoice[];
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

/** A number as somebody would type it, and a rating as the number in it: its scale is the field's. */
const typed = (value: unknown): unknown => {
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(typed);
  if (typeof value === 'object' && value !== null && 'scale_max' in value) return typed((value as { value?: unknown }).value);
  return value;
};

/** Saved values, as the form holds them. */
export function fieldForm(values: FieldValues | undefined): FieldValues {
  return ordered(
    Object.entries(values ?? {})
      .filter(([, value]) => !isEmpty(value))
      .map(([name, value]) => [name, typed(value)]),
  );
}

/** The form with one field changed; empty takes it out. */
export function withField(form: FieldValues, name: string, value: unknown): FieldValues {
  const { [name]: _before, ...rest } = form;
  return ordered(Object.entries(isEmpty(value) ? rest : { ...rest, [name]: value }));
}

/** Each field under a name of its own, `null` for an empty one, so an emptied field is a change too. */
export const fieldsApart = (names: readonly string[], values: FieldValues, prefix = ''): Record<string, unknown> =>
  Object.fromEntries(names.map((name) => [prefix + name, values[name] ?? null]));

/** The fields with the given ones put back. */
export const fieldsBack = (values: FieldValues, apart: FieldValues, prefix = ''): FieldValues =>
  Object.entries(apart)
    .filter(([name]) => name.startsWith(prefix))
    .reduce((all, [name, value]) => withField(all, name.slice(prefix.length), value), values);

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

/** What is chosen, as the field keeps it: ids, or for a mixed field each with its kind. */
export function referenceValue(type: string, chosen: readonly FieldReference[]): unknown {
  const items = pointsAt(type) === 'mixed' ? chosen : chosen.map(({ id }) => id);
  return isListKind(type) ? items : (items[0] ?? null);
}

/** One line per filled field, for somebody choosing between saved versions. */
export function fieldLines(
  data:
    | (EntryNames & { readonly definitions: readonly Pick<CustomFieldDefinition, 'namespace' | 'key' | 'name' | 'type'>[] })
    | null
    | undefined,
  values: FieldValues | undefined,
  words: {
    readonly yes: string;
    readonly no: string;
    readonly missing: string;
    readonly moment?: (iso: string) => string;
  },
): readonly string[] {
  if (!data || !values) return [];
  const names = new Map(
    [...data.entries, ...(data.records ?? []), ...data.files].map(({ id, name }) => [id, name]),
  );
  return data.definitions.flatMap((field) => {
    const value = values[fieldName(field)];
    if (isEmpty(value)) return [];
    const one = (item: unknown): string => {
      if (typeof item === 'boolean') return item ? words.yes : words.no;
      if (typeof item !== 'object' || item === null) {
        return field.type.endsWith('date_time') && words.moment ? words.moment(String(item)) : String(item);
      }
      const { value: rating, scale_max: top, text, url } = item as Record<string, unknown>;
      if (top !== undefined) return `${String(rating)}/${String(top)}`;
      return [text, url].filter(Boolean).join(' ');
    };
    const text =
      pointsAt(field.type) === null
        ? (Array.isArray(value) ? value : [value]).map(one).join(', ')
        : referencesIn(field.type, value).map(({ id }) => names.get(id) ?? words.missing).join(', ');
    return [`${field.name}: ${text}`];
  });
}

export type RecordChoiceKind = Exclude<ReferenceKind, 'entry' | 'file'>;
