/**
 * Content · infrastructure/sql-entry-import.repository.ts
 * Imports of the open store: how far each is, and what each row did.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { ContentImportState } from '@deservefirst/contracts';

import { parseJsonColumn } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { EntryBefore, EntryImport, ImportChange, ImportedRow, ImportStore } from '../application';

type Row = Record<string, unknown>;

/** Without `source`, which is the whole file. */
const COLUMNS = [
  'id', 'definition_id', 'file_name', 'state', 'details', 'last_row', 'total_rows', 'created_rows', 'updated_rows', 'failed_rows',
  'problems', 'user_id', 'user_name', 'created_at', 'finished_at', 'version',
] as const;
const SHOWN = 20;
/** Only what no screen sorts or counts by. */
const DETAILS = ['ignored', 'rights', 'tries', 'unchanged', 'heldAsDrafts'] as const;
const COLUMN_OF = {
  state: 'state', total: 'total_rows', row: 'last_row', created: 'created_rows', updated: 'updated_rows', failed: 'failed_rows',
  userId: 'user_id', userName: 'user_name', finishedAt: 'finished_at', confirmedAt: 'confirmed_at', source: 'source',
} as const;
const UNFINISHED: readonly ContentImportState[] = ['preview', 'queued', 'running', 'undoing', 'cancelled'];

/** A preview that has been read waits for a person, not for us. */
const isWorking = ({ state, total }: EntryImport): boolean => state !== 'preview' || total === null;

export class SqlEntryImports implements ImportStore {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['content_imports', 'content_import_rows'] });
  }

  private imports() {
    requireStoreContext('content.imports');
    return this.query.table<Row>('content_imports').whereNull('deleted_at');
  }

  private lines(importId: string) {
    requireStoreContext('content.imports');
    return this.query.table<Row>('content_import_rows').where('import_id', importId);
  }

  async create(entry: EntryImport, source: string): Promise<void> {
    requireStoreContext('content.imports');
    await this.query.table('content_imports').insert([
      {
        ...columnsOf(entry, entry),
        id: entry.id,
        definition_id: entry.definitionId,
        file_name: entry.fileName,
        source,
        created_at: entry.createdAt,
        updated_at: entry.createdAt,
        version: entry.version,
      },
    ]);
  }

  async find(id: string): Promise<EntryImport | null> {
    const row = await this.imports().select(...COLUMNS).where('id', id).first();
    return row ? toImport(row) : null;
  }

  async sourceOf(id: string): Promise<string | null> {
    const row = await this.imports().select('source').where('id', id).first();
    return row?.source === null || row?.source === undefined ? null : String(row.source);
  }

  async recent(definitionId: string): Promise<readonly EntryImport[]> {
    const rows = await this.imports()
      .select(...COLUMNS)
      .where('definition_id', definitionId)
      .orderBy('created_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(SHOWN)
      .get();
    return rows.map(toImport);
  }

  async working(): Promise<EntryImport | null> {
    return (await this.unfinished()).find(isWorking) ?? null;
  }

  async left(since: Date): Promise<readonly EntryImport[]> {
    return (await this.unfinished(since)).filter(isWorking);
  }

  private async unfinished(since?: Date): Promise<readonly EntryImport[]> {
    const query = this.imports()
      .select(...COLUMNS)
      .whereIn('state', [...UNFINISHED])
      .whereNull('finished_at')
      .orderBy('created_at', 'ASC');
    if (since) query.where('updated_at', '<', since);
    return (await query.get()).map(toImport);
  }

  async change(entry: EntryImport, to: ImportChange): Promise<EntryImport | null> {
    const { source: _source, confirmedAt: _confirmedAt, ...kept } = to;
    const next: EntryImport = { ...entry, ...kept, version: entry.version + 1 };
    const written = await this.imports()
      .where('id', entry.id)
      .where('version', entry.version)
      .update({ ...columnsOf(next, to), updated_at: new Date(), version: next.version });
    return written === 0 ? null : next;
  }

  async rows(importId: string): Promise<readonly ImportedRow[]> {
    const rows = await this.lines(importId).select('row_number', 'entry_id', 'action', 'entry_version').orderBy('row_number', 'ASC').get();
    return rows.map((row) => ({
      row: Number(row.row_number),
      entryId: String(row.entry_id),
      action: row.action === 'created' ? 'created' : 'updated',
      entryVersion: Number(row.entry_version),
    }));
  }

  async before(importId: string, row: number): Promise<EntryBefore | null> {
    const found = await this.lines(importId).select('previous').where('row_number', row).first();
    const held = parseJsonColumn(found?.previous) as (Omit<EntryBefore, 'publishedAt'> & { publishedAt: string | null }) | null | undefined;
    return held ? { ...held, publishedAt: held.publishedAt === null ? null : new Date(held.publishedAt) } : null;
  }

  async plan(importId: string, { row, entryId, action, entryVersion }: ImportedRow, before: EntryBefore | null): Promise<void> {
    requireStoreContext('content.imports');
    await this.query.table('content_import_rows').insert([
      {
        id: randomUUID(),
        import_id: importId,
        row_number: row,
        entry_id: entryId,
        action,
        entry_version: entryVersion,
        previous: before === null ? null : JSON.stringify(before),
        created_at: new Date(),
      },
    ]);
  }

  async settle(importId: string, row: number, entryVersion: number): Promise<void> {
    await this.lines(importId).where('row_number', row).update({ entry_version: entryVersion });
  }

  async forget(importId: string, row: number): Promise<void> {
    await this.lines(importId).where('row_number', row).delete();
  }

  async tidy(finishedBefore: Date, previewedBefore: Date): Promise<void> {
    const old = await this.imports()
      .select('id')
      .where('finished_at', '<', finishedBefore)
      .whereIn('state', ['done', 'cancelled', 'failed'])
      .get();
    for (const { id } of old) await this.lines(String(id)).delete();
    await this.imports()
      .where('state', 'preview')
      .whereNotNull('total_rows')
      .where('created_at', '<', previewedBefore)
      .update({ state: 'cancelled', source: null, finished_at: new Date(), updated_at: new Date() });
  }
}

type Column = string | number | Date | null;

function columnsOf(next: EntryImport, change: ImportChange): Record<string, Column> {
  const columns: Record<string, Column> = {};
  for (const [name, column] of Object.entries(COLUMN_OF)) {
    if (name in change) columns[column] = change[name as keyof typeof COLUMN_OF] ?? null;
  }
  if (change.problems) columns.problems = JSON.stringify(change.problems);
  if (DETAILS.some((name) => name in change)) {
    columns.details = JSON.stringify(Object.fromEntries(DETAILS.map((name) => [name, next[name]])));
  }
  return columns;
}

function toImport(row: Row): EntryImport {
  const details = (parseJsonColumn(row.details) ?? {}) as Partial<Pick<EntryImport, (typeof DETAILS)[number]>>;
  const problems = parseJsonColumn(row.problems);
  return {
    id: String(row.id),
    definitionId: String(row.definition_id),
    fileName: String(row.file_name),
    state: row.state as ContentImportState,
    total: row.total_rows === null || row.total_rows === undefined ? null : Number(row.total_rows),
    row: Number(row.last_row ?? 0),
    created: Number(row.created_rows ?? 0),
    updated: Number(row.updated_rows ?? 0),
    failed: Number(row.failed_rows ?? 0),
    unchanged: details.unchanged ?? 0,
    heldAsDrafts: details.heldAsDrafts ?? 0,
    ignored: details.ignored ?? [],
    rights: details.rights ?? { publish: false, files: false, content: false },
    tries: details.tries ?? 0,
    problems: Array.isArray(problems) ? (problems as EntryImport['problems']) : [],
    userId: row.user_id ? String(row.user_id) : null,
    userName: row.user_name ? String(row.user_name) : null,
    createdAt: new Date(row.created_at as string | Date),
    finishedAt: row.finished_at ? new Date(row.finished_at as string | Date) : null,
    version: Number(row.version),
  };
}
