/**
 * Web · lib/entry-draft.ts
 * An entry's form as the texts it is made of, for keeping them on the device.
 *
 * One part for each field of the type and each line of the listing, so that a
 * field somebody saved since is told from one that is still as it was, and the
 * words of each can be copied by themselves.
 * Layer: web/lib (pure).
 */

interface Parts {
  readonly values: Readonly<Record<string, unknown>>;
  readonly listing: object;
}

const VALUE = 'values.';
const LISTING = 'listing.';
export const valuePart = (key: string): string => `${VALUE}${key}`;

const named = (prefix: string, parts: object) =>
  Object.fromEntries(Object.entries(parts).map(([key, value]) => [`${prefix}${key}`, value]));

/** `keys` are the type's fields in order, so that words are copied in the order the form shows them. */
export const entryParts = <T extends Parts>({ values, listing, ...rest }: T, keys: readonly string[]): Record<string, unknown> => ({
  ...rest,
  ...named(VALUE, Object.fromEntries(keys.filter((key) => key in values).map((key) => [key, values[key]]))),
  ...named(LISTING, listing),
});

/** The form with some of its parts put back. */
export function withEntryParts<T extends Parts>(form: T, parts: Readonly<Record<string, unknown>>): T {
  const under = (prefix: string) =>
    Object.fromEntries(
      Object.entries(parts).filter(([name]) => name.startsWith(prefix)).map(([name, value]) => [name.slice(prefix.length), value]),
    );
  const rest = Object.fromEntries(Object.entries(parts).filter(([name]) => !name.startsWith(VALUE) && !name.startsWith(LISTING)));
  return { ...form, ...rest, values: { ...form.values, ...under(VALUE) }, listing: { ...form.listing, ...under(LISTING) } };
}
