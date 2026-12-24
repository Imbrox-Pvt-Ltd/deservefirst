/**
 * Files · infrastructure/sql-folder.repository.ts
 * The library's folders, and which files are in them.
 *
 * Every change of the tree holds the store's folders while it looks and writes.
 * Two moves at once could otherwise put each folder into the other, and neither
 * would ever be seen again.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query, as, count } from '../../../core/query';
import { FolderTree, folderHandle, type Folder } from '../domain';

type Row = Record<string, unknown>;
const BATCH = 500;

const folderOf = (row: Row): Folder => ({
  id: String(row.id),
  name: String(row.name),
  parentId: row.parent_id ? String(row.parent_id) : null,
  createdAt: new Date(row.created_at as string | Date).toISOString(),
  updatedAt: new Date(row.updated_at as string | Date).toISOString(),
  version: Number(row.version),
});

export class SqlFolderRepository {
  private readonly query: Query;

  constructor(executor: QueryExecutor, storeId: string, dialect: SqlDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['file_folders', 'files'] }).forStore(storeId);
  }

  private folders() {
    return this.query.table<Row>('file_folders');
  }

  private files() {
    return this.query.table<Row>('files');
  }

  async tree(): Promise<FolderTree> {
    const [folders, counted] = await Promise.all([this.folders().orderBy('name').orderBy('id').get(), this.counted()]);
    return new FolderTree(folders.map(folderOf), counted);
  }

  private async counted(): Promise<ReadonlyMap<string, number>> {
    const rows = await this.files().select('folder_id', as(count(), 'files')).whereNotNull('folder_id').whereNull('deleted_at').groupBy('folder_id').get();
    return new Map(rows.map((row) => [String(row.folder_id), Number(row.files)]));
  }

  /** One change of the tree, on its own. What it throws leaves all as it was. */
  changing<T>(work: (tree: FolderTree) => Promise<T>): Promise<T> {
    return this.query.together(async () => {
      await this.folders().select('id').orderBy('id').forUpdate().get();
      return work(await this.tree());
    });
  }

  /** While a file goes into this folder, the folder cannot be deleted. */
  receiving<T>(id: string, work: (tree: FolderTree) => Promise<T>): Promise<T> {
    return this.query.together(async () => {
      await this.folders().select('id').where('id', id).forShare().get();
      return work(await this.tree());
    });
  }

  async insert(name: string, parentId: string | null): Promise<Folder> {
    const at = new Date();
    const id = randomUUID();
    await this.folders().insert([
      { id, handle: folderHandle(parentId, name), created_at: at, updated_at: at, version: 1, name, parent_id: parentId },
    ]);
    return { id, name, parentId, createdAt: at.toISOString(), updatedAt: at.toISOString(), version: 1 };
  }

  /** Another name, another place, or both. */
  async change(folder: Folder, { name = folder.name, parentId = folder.parentId }: { readonly name?: string; readonly parentId?: string | null }): Promise<Folder> {
    const at = new Date();
    const version = folder.version + 1;
    await this.folders().where('id', folder.id).update({
      name, parent_id: parentId, handle: folderHandle(parentId, name), version, updated_at: at,
    });
    return { ...folder, name, parentId, version, updatedAt: at.toISOString() };
  }

  /** The version of a file stays: where it lies is no edit of it. */
  async moveFiles(ids: readonly string[], to: string | null): Promise<void> {
    if (ids.length > 0) await this.files().whereIn('id', [...ids]).whereNull('deleted_at').update({ folder_id: to });
  }

  async remove(ids: readonly string[]): Promise<void> {
    for (let from = 0; from < ids.length; from += BATCH) await this.folders().whereIn('id', ids.slice(from, from + BATCH)).delete();
  }
}
