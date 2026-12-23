/**
 * Contracts · public-name.ts
 * What may be printed where strangers read it as somebody's name.
 *
 * A person's sign-in address was once used for a byline when they had no name,
 * and was published on every post they wrote. So a value that contains an
 * address is not a name, whoever stored it.
 * Layer: contracts (pure functions; no React, no I/O).
 */

const ADDRESS = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/;

export function containsEmail(value: string): boolean {
  return ADDRESS.test(value);
}

/** The name as written, or null when there is none that may be shown. */
export function publicName(value: string | null | undefined): string | null {
  const name = (value ?? '').trim();
  return name === '' || containsEmail(name) ? null : name;
}

/** Never falls back to the account's address, or to any part of it. */
export function fullName(person: {
  readonly firstName: unknown;
  readonly lastName: unknown;
}): string | null {
  return publicName(
    [person.firstName, person.lastName]
      .map((part) => (typeof part === 'string' ? part.trim() : ''))
      .filter((part) => part !== '')
      .join(' '),
  );
}
