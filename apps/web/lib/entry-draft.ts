/**
 * Web · lib/entry-draft.ts
 * An entry's form as the texts it is made of, for keeping them on the device.
 *
 * One part for each field of the type and each line of the listing, so that a
 * field somebody saved since is told from one that is still as it was, and the
 * words of each can be copied by themselves.
 * Layer: web/lib (pure).
 */

import { referencesIn } from '@deservefirst/contracts';

import { withField, type EntryNames, type FieldValues } from './custom-field-form';

interface Parts {
  readonly values: FieldValues;
  readonly listing: object;
}

const VALUE = 'values.';
const LISTING = 'listing.';
export const valuePart = (key: string): string => `${VALUE}${key}`;

const named = (prefix: string, parts: object) =>
  Object.fromEntries(Object.entries(parts).map(([key, value]) => [`${prefix}${key}`, value]));

/**
 * `keys` are the type's fields in order, so that words are copied in the order
 * the form shows them. An empty field is null: emptying one is a change too.
 */
export const entryParts = <T extends Parts>({ values, listing, ...rest }: T, keys: readonly string[]): Record<string, unknown> => ({
  ...rest,
  ...named(VALUE, Object.fromEntries(keys.map((key) => [key, values[key] ?? null]))),
  ...named(LISTING, listing),
});

/** The form with some of its parts put back. */
export function withEntryParts<T extends Parts>(form: T, parts: Readonly<Record<string, unknown>>): T {
  const under = (prefix: string) =>
    Object.fromEntries(
      Object.entries(parts).filter(([name]) => name.startsWith(prefix)).map(([name, value]) => [name.slice(prefix.length), value]),
    );
  const rest = Object.fromEntries(Object.entries(parts).filter(([name]) => !name.startsWith(VALUE) && !name.startsWith(LISTING)));
  return {
    ...form,
    ...rest,
    values: Object.entries(under(VALUE)).reduce<FieldValues>((all, [key, value]) => withField(all, key, value), form.values),
    listing: { ...form.listing, ...under(LISTING) },
  };
}

/**
 * Stand-ins for what put-back values point at. Only ids are kept on the device,
 * and a reference nobody has looked up yet is not one that was deleted.
 */
export const namesToCome = (
  fields: readonly { readonly key: string; readonly type: string }[],
  parts: Readonly<Record<string, unknown>>,
  known: (id: string) => boolean,
  name: string,
): Pick<EntryNames, 'entries' | 'files'> => {
  const unknown = fields.flatMap(({ key, type }) => referencesIn(type, parts[valuePart(key)])).filter(({ id }) => !known(id));
  return {
    entries: unknown.filter(({ kind }) => kind !== 'file').map(({ id }) => ({ id, name, status: 'published' })),
    files: unknown.filter(({ kind }) => kind === 'file').map(({ id }) => ({ id, name, url: '', alt: '', mimeType: '' })),
  };
};
