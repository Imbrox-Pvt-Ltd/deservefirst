/**
 * Content · api/accept.ts
 * What a write may say, checked before any of it is used.
 *
 * A field nobody reads used to be dropped and the write answered success, so a
 * client that misspelt one, or sent one this route leaves to another, was told
 * its change was saved. Every write names the fields it reads, and the first
 * other one is refused by name.
 * Layer: api.
 */

import { ContentInvariantError } from '../domain';

type Body = Readonly<Record<string, unknown>>;

/** `within` names the object the fields sit in, as in `seo.title`. */
export function acceptOnly(body: Body, fields: readonly string[], within = ''): void {
  for (const [name, value] of Object.entries(body)) {
    if (value === undefined || fields.includes(name)) continue;
    const field = `${within}${name}`;
    throw new ContentInvariantError(field, 'is not something this can save', 'content.field.unknown', { field });
  }
}

/** The page write that leaves visibility to its own route, and says where it is. */
export function refusePageStatus(body: Body): void {
  if (body.status === undefined) return;
  throw new ContentInvariantError(
    'status',
    'a page is shown or hidden at /content/pages/{id}/status, not by saving it',
    'content.pageStatus.separate',
  );
}

/** A list, or nothing said. Anything else would have been read as an empty one. */
export function listOf(value: unknown, field: string): readonly unknown[] | undefined {
  if (value === undefined || Array.isArray(value)) return value as readonly unknown[] | undefined;
  throw new ContentInvariantError(field, 'must be a list', 'content.list.invalid');
}
