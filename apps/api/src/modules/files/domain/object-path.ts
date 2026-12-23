/**
 * Files · domain/object-path.ts
 * Where one store's object lives, or a refusal.
 *
 * Every provider asks here, because both halves of the address arrive from the
 * public file route and only one of them used to be checked. The key was held
 * inside the store's directory, but the store id CHOSE that directory — so an
 * id of `../..` moved the wall instead of climbing it, and an anonymous request
 * could read any file two levels above the storage root, `.env` included.
 *
 * An allowlist of characters rather than a hunt for `..`: a store id is an
 * identifier this platform issued, so anything that is not one is not a store.
 * Layer: domain.
 */

const STORE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const MAX_KEY_LENGTH = 512;

export class ObjectPathError extends Error {
  readonly status = 400;
  readonly code = 'validation_failed';
  constructor() {
    super('That file path is not allowed.');
    this.name = 'ObjectPathError';
  }
}

/** Whether this pair could name an object at all. */
export function isObjectPath(storeId: string, path: string): boolean {
  return (
    STORE_ID.test(storeId) &&
    path.length <= MAX_KEY_LENGTH &&
    path.split('/').every((segment) => SEGMENT.test(segment))
  );
}

export function assertObjectPath(storeId: string, path: string): void {
  if (!isObjectPath(storeId, path)) throw new ObjectPathError();
}

/** `[prefix/]storeId/path`, with the store id always the platform's own. */
export function objectPathFor(prefix: string, storeId: string, path: string): string {
  assertObjectPath(storeId, path);
  const base = prefix.replace(/^\/+|\/+$/g, '');
  return base === '' ? `${storeId}/${path}` : `${base}/${storeId}/${path}`;
}
