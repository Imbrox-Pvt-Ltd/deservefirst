/**
 * Content · application/type-live.ts
 * Which changes to a content type readers see at once.
 *
 * A type has no draft. While entries of it are live, or will be by themselves,
 * changing what readers get of it takes the right to publish as well as the
 * right to manage types. Adding a field, moving one, its note and its rules
 * leave what is published as it is, or concern later saves only. A field put
 * back is an addition too, unless published entries still hold values in it:
 * that is asked of the entries, by the service.
 * Layer: application (pure).
 */

import type { Reach } from '../../../core/entity-toolkit';
import type { MetaobjectDefinition } from '../domain';
import type { entryReach } from './entry-live';

/** A type with entries readers see is on the site as soon as it is saved. */
export const typeReach = (entries: ReturnType<typeof entryReach>): Reach => (entries === 'live' ? 'always' : entries);

export function changesWhatReadersSee(before: MetaobjectDefinition, after: MetaobjectDefinition): boolean {
  const now = new Map(after.fields.map((field) => [field.key, field]));
  const settings = Object.keys(after.settings) as (keyof MetaobjectDefinition['settings'])[];
  return (
    // Themes print the names of the type and of its fields.
    before.name !== after.name ||
    before.displayNameKey !== after.displayNameKey ||
    before.fields.some(({ key, type, name }) => now.get(key)?.type !== type || now.get(key)?.name !== name) ||
    // One that comes back as another kind has its stored values rewritten.
    before.hiddenFields.some(({ key, type }) => now.has(key) && now.get(key)?.type !== type) ||
    settings.some((name) => before.settings[name] !== after.settings[name])
  );
}
