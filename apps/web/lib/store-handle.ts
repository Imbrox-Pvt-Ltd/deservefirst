/**
 * Web · lib/store-handle.ts
 * The address a store lives at.
 *
 * GENERATED, not asked for. The captured reference lands on a handle like
 * `juawbf-az` that the merchant never chose — because at this moment they are
 * trying to open a store, not name a URL, and a taken-handle error on the first
 * screen is the worst possible first impression. Naming comes later, as a setup
 * task, when there is something to name.
 *
 * Derived from the name when there is one, so `Nightshift Studio` becomes
 * `nightshift-studio-4f2k` — recognisable in a URL bar, and still unique
 * without a round trip to check.
 * Layer: web.
 */

/** Lowercase, hyphenated, and stripped of anything a URL would escape. */
function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    // Drop accents rather than percent-encoding them; a store address should be
    // typeable on any keyboard.
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/**
 * Four characters from an alphabet with no vowels and no lookalikes.
 *
 * No vowels, so it cannot accidentally spell something. No `0`/`o` or `1`/`l`,
 * because this ends up read aloud down a phone line to support.
 */
function suffix(): string {
  const alphabet = '23456789bcdfghjkmnpqrstvwxz';
  let out = '';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return out;
}

export function generateStoreHandle(name: string): string {
  const base = slug(name);
  return base ? `${base}-${suffix()}` : `store-${suffix()}${suffix()}`;
}
