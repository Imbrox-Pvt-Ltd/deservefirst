/**
 * Files · infrastructure/sql-file.repository.ts
 * The library's rows.
 *
 * Thin, like every repository here: what a file may be is settled in the domain
 * before anything reaches this file. Its only judgements are that every
 * statement carries `store_id` — the isolation the whole platform rests on —
 * and that archiving sets a status while deleting sets `deleted_at`, because
 * those are two different promises to a merchant and swapping them silently is
 * the failure §4.7 names outright.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Query, col, contains, like, not, now, or } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { FileKind, FileSort, FileStatus, StoredFile } from '../domain';

interface Row extends Record<string, unknown> {}

export interface NewFileRow {
  readonly name: string;
  readonly alt: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly storageKey: string;
  readonly width: number | null;
  readonly height: number | null;
}

export class SqlFileRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly storeId: string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * Built per store, so the tenant comes from the constructor rather than a
     * request context — `forStore` supplies it to reads, updates and the
     * insert's VALUES alike.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['files'],
    }),
  ) {}

  private files() {
    return this.query.forStore(this.storeId).table<Row>('files');
  }

  private toFile(row: Row): StoredFile {
    return {
      id: String(row.id),
      name: String(row.name ?? ''),
      alt: String(row.alt ?? ''),
      mimeType: String(row.mime_type ?? 'application/octet-stream'),
      sizeBytes: Number(row.size_bytes ?? 0),
      storageKey: String(row.storage_key ?? ''),
      width: row.width === null || row.width === undefined ? null : Number(row.width),
      height: row.height === null || row.height === undefined ? null : Number(row.height),
      status: (String(row.status ?? 'ready') as FileStatus),
      createdAt: new Date(String(row.created_at ?? new Date().toISOString())).toISOString(),
    };
  }

  /**
   * The library, newest first.
   *
   * `status` is a filter rather than a default of "everything": the archived
   * view exists precisely so archived files are somewhere, and mixing them into
   * the main grid would make archiving look like it did nothing.
   */
  async list(
    options: {
      status?: FileStatus;
      search?: string;
      kind?: FileKind;
      sort?: FileSort;
    } = {},
  ): Promise<readonly StoredFile[]> {
    const query = this.files().whereNull('deleted_at');

    if (options.status) query.where('status', options.status);

    /**
     * Images or everything else.
     *
     * By mime prefix rather than by extension: a `.jpg` renamed to `.txt` is
     * still an image and still draws a thumbnail, and the prefix is what the
     * screen already branches on when it decides between a picture and a badge.
     */
    const images = like(col('mime_type'), 'image/%');
    if (options.kind === 'image') query.whereCondition(images);
    if (options.kind === 'document') query.whereCondition(not(images));

    if (options.search && options.search.trim() !== '') {
      // Name and alt together: somebody searching "logo" means the picture,
      // and half the time the word they remember is in the description.
      const term = options.search.trim();
      query.whereCondition(or(contains('name', term), contains('alt', term)));
    }

    /**
     * A closed set mapped here, never a column name from the caller.
     *
     * `ORDER BY` cannot be a bound parameter, so anything reaching it is
     * concatenated — and a sort key taken straight from a query string is an
     * injection point with a friendly name.
     */
    const order = {
      newest: ['created_at', 'DESC'],
      oldest: ['created_at', 'ASC'],
      name: ['name', 'ASC'],
      largest: ['size_bytes', 'DESC'],
    }[options.sort ?? 'newest'] as [string, 'ASC' | 'DESC'];

    const rows = await query.orderBy(order[0], order[1]).get();
    return rows.map((row) => this.toFile(row));
  }

  async get(id: string): Promise<StoredFile | null> {
    const row = await this.files().where('id', id).whereNull('deleted_at').first();
    return row ? this.toFile(row) : null;
  }

  async insert(id: string, file: NewFileRow): Promise<StoredFile> {
    await this.files().insert([
      {
        id,
        handle: file.storageKey,
        created_at: now(),
        updated_at: now(),
        version: 1,
        name: file.name,
        alt: file.alt,
        mime_type: file.mimeType,
        size_bytes: file.sizeBytes,
        storage_key: file.storageKey,
        width: file.width,
        height: file.height,
        status: 'ready',
      },
    ]);

    const created = await this.get(id);
    if (!created) throw new Error('The file row vanished immediately after it was written.');
    return created;
  }

  /** Alt text, and nothing else — the bytes are immutable once uploaded. */
  async setAlt(id: string, alt: string): Promise<void> {
    await this.files().where('id', id).update({ alt, updated_at: new Date() });
  }

  /** Archive and restore are the same write in two directions, so one method. */
  async setStatus(id: string, status: FileStatus): Promise<void> {
    await this.files().where('id', id).update({ status, updated_at: new Date() });
  }

  /**
   * Soft delete. The bytes go, the row stays.
   *
   * A page or a product may still reference this file, and a hard delete would
   * turn every one of those references into a broken image with nothing to
   * explain it. The row is what lets the admin say "this was deleted" later.
   */
  async softDelete(id: string): Promise<void> {
    await this.files().where('id', id).update({ deleted_at: new Date() });
  }

  /** For the service, which needs an id before it writes bytes. */
  nextId(): string {
    return randomUUID();
  }
}
