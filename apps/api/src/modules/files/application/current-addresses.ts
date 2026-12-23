/**
 * Files · application/current-addresses.ts
 * Gives every file address in a page the version the file has now.
 *
 * Content keeps the address it was given, version included, and a browser may
 * keep what that address returned for a year. After a replacement the address
 * answers with the new picture, but a visitor who saw the old one would never
 * ask. A page that names the new version makes them ask at once, whichever
 * post, setting or theme file the address came from.
 *
 * Only the version is touched, and only of this store's own files.
 * Layer: application.
 */

import { fileIdsLinkedIn } from '../domain';

export type VersionsOf = (ids: readonly string[]) => Promise<ReadonlyMap<string, string>>;

export async function withCurrentVersions(text: string, storeId: string, versionsOf: VersionsOf): Promise<string> {
  const ids = fileIdsLinkedIn(text, storeId);
  if (ids.length === 0) return text;
  const versions = await versionsOf(ids);
  // `storeId` is already known to be an identifier: an id was just found under it.
  return text.replace(
    // pattern-from: a store id we made.
    new RegExp(`(/files/${storeId}/files/([0-9a-f-]{36})-[A-Za-z0-9._-]*\\?v=)[0-9a-f]+`, 'g'),
    (address, before: string, id: string) => (versions.has(id) ? `${before}${versions.get(id)}` : address),
  );
}
