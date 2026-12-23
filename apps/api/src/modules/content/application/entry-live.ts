/**
 * Content · application/entry-live.ts
 * The store-wide rule for changing what readers see, asked of an entry.
 *
 * Asked of the entry as it is stored, before the change, by everything that
 * writes one: the editor, bulk edits and imports. A type without pages counts
 * too, because a theme can show its entries anywhere.
 * Layer: application.
 */

import { assertMayChangeLive, type PublishRight, type Reach } from '../../../core/entity-toolkit';
import { isEntryLive, type MetaobjectEntry } from '../domain';
import type { Actor } from './blog-post-service';

/** Who writes an entry. Whether they may publish is always stated, never assumed. */
export type EntryActor = Omit<Actor, 'canPublish'> & PublishRight;

type Shown = Pick<MetaobjectEntry, 'status' | 'publishedAt'>;

export const entryReach = (entry: Shown, now: Date): Exclude<Reach, 'always'> =>
  isEntryLive(entry, now) ? 'live' : entry.status === 'published' ? 'scheduled' : 'draft';

export const assertMayChangeEntry = (right: PublishRight, entry: Shown, now: Date): void =>
  assertMayChangeLive(right, entryReach(entry, now));
