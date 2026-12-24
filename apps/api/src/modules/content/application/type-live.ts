/**
 * Content · application/type-live.ts
 * Which changes to a content type, or to a field of posts, pages and blogs,
 * readers see at once.
 *
 * A type has no draft. While entries of it are live, or will be by themselves,
 * changing what readers get of it takes the right to publish as well as the
 * right to manage types. Adding a field, moving one, its note and its rules
 * leave what is published as it is, or concern later saves only. A field put
 * back is an addition too, unless published entries still hold values in it:
 * that is asked of the entries, by the service.
 *
 * A field of a post, a page or a blog follows the same rule, one field at a
 * time: only records that hold a value in it count, and only while themes may
 * read it. Themes are given its value and its kind, never its label.
 * Layer: application (pure).
 */

import type { CustomFieldDefinition } from '@deservefirst/contracts';

import { assertMayChangeLive, mayPublish, type PublishRight, type Reach } from '../../../core/entity-toolkit';
import type { MetaobjectDefinition } from '../domain';
import type { entryReach } from './entry-live';

/** A type with entries readers see is on the site as soon as it is saved. */
export const typeReach = (entries: ReturnType<typeof entryReach>): Reach => (entries === 'live' ? 'always' : entries);

/** Asked before anything readers would see of a type or a field is changed or destroyed. */
export async function assertMayReshape(
  right: PublishRight,
  reach: () => Promise<ReturnType<typeof entryReach>>,
): Promise<void> {
  if (!mayPublish(right)) assertMayChangeLive(right, typeReach(await reach()));
}

/** What readers get of a field, beside its values. Null when they get nothing. */
export interface SeenField {
  readonly type: string;
  readonly words: readonly string[];
}

export const fieldSeenDifferently = (before: SeenField | null, after: SeenField | null): boolean =>
  before === null || after === null
    ? before !== after
    : before.type !== after.type || JSON.stringify(before.words) !== JSON.stringify(after.words);

/** The choices are what the values are made of; in which order they are offered is not. */
export const seenOfCustomField = (field: Pick<CustomFieldDefinition, 'type' | 'rules' | 'onStorefront'>): SeenField | null =>
  field.onStorefront ? { type: field.type, words: [...(field.rules.choices ?? [])].sort() } : null;

/** Themes print the names of an entry's fields. */
const seenOfEntryField = (field: MetaobjectDefinition['fields'][number] | undefined): SeenField | null =>
  field ? { type: field.type, words: [field.name] } : null;

export function changesWhatReadersSee(before: MetaobjectDefinition, after: MetaobjectDefinition): boolean {
  const now = new Map(after.fields.map((field) => [field.key, field]));
  const settings = Object.keys(after.settings) as (keyof MetaobjectDefinition['settings'])[];
  return (
    // Themes print the name of the type too.
    before.name !== after.name ||
    before.displayNameKey !== after.displayNameKey ||
    before.fields.some((field) => fieldSeenDifferently(seenOfEntryField(field), seenOfEntryField(now.get(field.key)))) ||
    // One that comes back as another kind has its stored values rewritten.
    before.hiddenFields.some(({ key, type }) => now.has(key) && now.get(key)?.type !== type) ||
    settings.some((name) => before.settings[name] !== after.settings[name])
  );
}
