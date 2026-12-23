/**
 * Content · application/entry-live.ts
 * Who may change an entry, by how it reaches readers now.
 * Layer: application (pure).
 */

import { assertMayChangeLive, type PublishRight, type Reach } from '../../../core/entity-toolkit';
import { isEntryLive, type MetaobjectEntry } from '../domain';

type Visible = Pick<MetaobjectEntry, 'status' | 'publishedAt'>;

/** Scheduled: readers will see it by its date, without anybody deciding again. */
export const entryReach = (entry: Visible, now: Date): Reach =>
  entry.status !== 'published' ? 'draft' : isEntryLive(entry, now) ? 'live' : 'scheduled';

/** Asked of the entry as it is stored, before the change. */
export function assertMayChangeEntry(actor: PublishRight, entry: Visible, now: Date): void {
  assertMayChangeLive(actor, entryReach(entry, now));
}
