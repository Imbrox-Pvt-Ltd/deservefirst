/**
 * Content · infrastructure/sql-field-type-change.ts
 * Gives fields of a content type another kind, with every entry that holds them.
 *
 * All of it or none. A type may have thousands of entries, so they are first
 * read in batches with nothing locked, and a value that does not fit ends it
 * there. Then the type's own row is locked, which every save of an entry waits
 * for, and only what changed since, or has to be written, is read again.
 * Layer: infrastructure.
 */

import { StaleWriteError } from '../../../core/entity-toolkit';
import type { Query } from '../../../core/query';
import {
  refittedValues,
  withEntryText,
  type FieldTypeChange,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type MetaobjectFieldDefinition,
} from '../domain';

const TYPES = 'metaobject_definitions';
const ENTRIES = 'metaobject_entries';
/** One entry may hold megabytes, so few at a time. */
const BATCH = 50;

/** The first field with values that do not fit, and how many entries hold one. */
export interface Misfits {
  readonly key: string;
  readonly count: number;
}

interface Stored {
  readonly toEntry: (row: Record<string, unknown>) => MetaobjectEntry;
  /** Writes the type itself, if it is still at the version it was read at. */
  readonly writeType: (tx: Query) => Promise<void>;
}

class DoesNotFit extends Error {
  constructor(readonly misfits: Misfits) {
    super('A stored value does not fit the new kind of its field.');
  }
}

const inBatches = <T>(all: readonly T[]): readonly (readonly T[])[] =>
  Array.from({ length: Math.ceil(all.length / BATCH) }, (_, at) => all.slice(at * BATCH, (at + 1) * BATCH));

export async function changeFieldTypes(
  query: Query,
  next: MetaobjectDefinition,
  changes: readonly FieldTypeChange[],
  stored: Stored,
): Promise<Misfits | null> {
  const seen = new Map<string, number>();
  const toWrite = new Set<string>();
  const counts = new Map<string, number>();

  /** The entry as it has to be written, or null where it stays as it is. */
  const refit = (entry: MetaobjectEntry, misfit: (key: string) => void): MetaobjectEntry | null => {
    const { values, misfits } = refittedValues(changes, entry.values);
    misfits.forEach(misfit);
    const written = withEntryText(next, { ...entry, values, version: entry.version + 1 });
    const same =
      written.displayName === entry.displayName &&
      written.searchText === entry.searchText &&
      changes.every(({ to: { key } }) => JSON.stringify(values[key]) === JSON.stringify(entry.values[key]));
    return same ? null : written;
  };
  const worst = (found: ReadonlyMap<string, number>): Misfits | null => {
    const first = changes.find(({ to }) => found.has(to.key));
    return first ? { key: first.to.key, count: found.get(first.to.key)! } : null;
  };
  const entriesOf = (from: Query) =>
    from.table<Record<string, unknown>>(ENTRIES).where('definition_id', next.id).whereNull('deleted_at');

  for (let after = ''; ; ) {
    const rows = await entriesOf(query).where('id', '>', after).orderBy('id', 'ASC').limit(BATCH).get();
    for (const row of rows) {
      const entry = stored.toEntry(row);
      seen.set(entry.id, entry.version);
      if (refit(entry, (key) => counts.set(key, (counts.get(key) ?? 0) + 1))) toWrite.add(entry.id);
    }
    if (rows.length < BATCH) break;
    after = String(rows.at(-1)!.id);
  }
  const early = worst(counts);
  if (early) return early;

  try {
    await query.transaction(async (tx) => {
      await stored.writeType(tx);
      // Locking reads: they see what was saved while this waited for the type.
      const now = await entriesOf(tx).select('id', 'version').lockForShare().get();
      const again = now.map((row) => String(row.id)).filter((id, at) => toWrite.has(id) || seen.get(id) !== Number(now[at]!.version));
      const late = new Map<string, number>();
      for (const ids of inBatches(again)) {
        const rows = await entriesOf(tx).whereIn('id', [...ids]).lockForShare().get();
        for (const row of rows) {
          const written = refit(stored.toEntry(row), (key) => late.set(key, (late.get(key) ?? 0) + 1));
          if (!written || late.size > 0) continue;
          // The version moves, so a save that read the old value is told it is out of date.
          await tx.table(ENTRIES).where('id', written.id).update({
            values: JSON.stringify(written.values),
            display_name: written.displayName,
            search_text: written.searchText,
            version: written.version,
          });
        }
      }
      const found = worst(late);
      if (found) throw new DoesNotFit(found);
    });
    return null;
  } catch (error) {
    if (error instanceof DoesNotFit) return error.misfits;
    throw error;
  }
}

/**
 * Writes an entry while its type's fields are still of the kinds its values
 * were checked against. The lock is shared: entries of one type do not wait
 * for each other, only for a change of the type.
 */
export async function whileTypeStands<T>(
  query: Query,
  entry: Pick<MetaobjectEntry, 'id' | 'definitionId' | 'version'>,
  checkedAgainst: readonly MetaobjectFieldDefinition[],
  write: (tx: Query) => Promise<T>,
): Promise<T> {
  return query.transaction(async (tx) => {
    const type = await tx
      .table<Record<string, unknown>>(TYPES)
      .select('fields')
      .where('id', entry.definitionId)
      .whereNull('deleted_at')
      .lockForShare()
      .first();
    const fields = (typeof type?.fields === 'string' ? JSON.parse(type.fields) : (type?.fields ?? [])) as readonly MetaobjectFieldDefinition[];
    const now = new Map(fields.map(({ key, type: kind }) => [key, kind]));
    if (!type || checkedAgainst.some(({ key, type: kind }) => now.has(key) && now.get(key) !== kind)) {
      throw new StaleWriteError('Content type', entry.definitionId, entry.version, entry.version);
    }
    return write(tx);
  });
}
