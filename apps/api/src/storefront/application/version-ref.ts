/**
 * Storefront · application/version-ref.ts
 * A theme's version reference, worked out without holding up anybody else.
 *
 * A theme may be a hundred megabytes. Publishing and copying one happen on the
 * thread that answers every request, so this lets the others go between files.
 * Layer: application.
 */

import { setImmediate } from 'node:timers/promises';

import { VersionHash, inVersionOrder, type ThemeFile } from '../domain';

/** Read in one go. A few milliseconds of work. */
const AT_ONCE = 2 * 1024 * 1024;

export async function versionRefInTurns(files: readonly ThemeFile[]): Promise<string> {
  const hash = new VersionHash();
  let since = 0;
  for (const file of inVersionOrder(files)) {
    if (since > AT_ONCE) {
      await setImmediate();
      since = 0;
    }
    hash.add(file);
    since += file.contents.length;
  }
  return hash.ref();
}
