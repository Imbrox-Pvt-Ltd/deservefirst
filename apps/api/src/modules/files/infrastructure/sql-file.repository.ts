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

import { Binder, writerFor } from '../../../core/database/bind';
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
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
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
    const bind = new Binder(this.dialect);
    const where = [
      `${this.q('store_id')} = ${bind.add(this.storeId)}`,
      `${this.q('deleted_at')} IS NULL`,
    ];

    if (options.status) where.push(`${this.q('status')} = ${bind.add(options.status)}`);

    /**
     * Images or everything else.
     *
     * By mime prefix rather than by extension: a `.jpg` renamed to `.txt` is
     * still an image and still draws a thumbnail, and the prefix is what the
     * screen already branches on when it decides between a picture and a badge.
     */
    if (options.kind === 'image') where.push(`${this.q('mime_type')} LIKE 'image/%'`);
    if (options.kind === 'document') where.push(`${this.q('mime_type')} NOT LIKE 'image/%'`);
    if (options.search && options.search.trim() !== '') {
      // Name and alt together: somebody searching "logo" means the picture,
      // and half the time the word they remember is in the description.
      const like = `%${options.search.trim().toLowerCase()}%`;
      where.push(
        `(LOWER(${this.q('name')}) LIKE ${bind.add(like)} OR LOWER(${this.q('alt')}) LIKE ${bind.add(like)})`,
      );
    }

    /**
     * A closed set mapped here, never a column name from the caller.
     *
     * `ORDER BY` cannot be a bound parameter, so anything reaching it is
     * concatenated — and a sort key taken straight from a query string is an
     * injection point with a friendly name.
     */
    const order = {
      newest: `${this.q('created_at')} DESC`,
      oldest: `${this.q('created_at')} ASC`,
      name: `${this.q('name')} ASC`,
      largest: `${this.q('size_bytes')} DESC`,
    }[options.sort ?? 'newest'];

    const sql = `SELECT * FROM ${this.q('files')}
        WHERE ${where.join(' AND ')}
        ORDER BY ${order}`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => this.toFile(row));
  }

  async get(id: string): Promise<StoredFile | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('files')}
        WHERE ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('store_id')} = ${bind.add(this.storeId)}
          AND ${this.q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    const [row] = await this.executor.query<Row>(statement.sql, statement.parameters);
    return row ? this.toFile(row) : null;
  }

  async insert(id: string, file: NewFileRow): Promise<StoredFile> {
    const writer = writerFor(this.executor, 'saving a file');
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('files')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('name')}, ${this.q('alt')}, ${this.q('mime_type')}, ${this.q('size_bytes')},
         ${this.q('storage_key')}, ${this.q('width')}, ${this.q('height')}, ${this.q('status')})
      VALUES (${bind.add(id)}, ${bind.add(this.storeId)}, ${bind.add(file.storageKey)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(file.name)}, ${bind.add(file.alt)}, ${bind.add(file.mimeType)},
              ${bind.add(file.sizeBytes)}, ${bind.add(file.storageKey)},
              ${bind.add(file.width)}, ${bind.add(file.height)}, 'ready')`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);

    const created = await this.get(id);
    if (!created) throw new Error('The file row vanished immediately after it was written.');
    return created;
  }

  /** Alt text, and nothing else — the bytes are immutable once uploaded. */
  async setAlt(id: string, alt: string): Promise<void> {
    const writer = writerFor(this.executor, 'updating alt text');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('files')}
        SET ${this.q('alt')} = ${bind.add(alt)}, ${this.q('updated_at')} = ${bind.add(new Date())}
        WHERE ${this.q('id')} = ${bind.add(id)} AND ${this.q('store_id')} = ${bind.add(this.storeId)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /** Archive and restore are the same write in two directions, so one method. */
  async setStatus(id: string, status: FileStatus): Promise<void> {
    const writer = writerFor(this.executor, 'archiving a file');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('files')}
        SET ${this.q('status')} = ${bind.add(status)}, ${this.q('updated_at')} = ${bind.add(new Date())}
        WHERE ${this.q('id')} = ${bind.add(id)} AND ${this.q('store_id')} = ${bind.add(this.storeId)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /**
   * Soft delete. The bytes go, the row stays.
   *
   * A page or a product may still reference this file, and a hard delete would
   * turn every one of those references into a broken image with nothing to
   * explain it. The row is what lets the admin say "this was deleted" later.
   */
  async softDelete(id: string): Promise<void> {
    const writer = writerFor(this.executor, 'deleting a file');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('files')}
        SET ${this.q('deleted_at')} = ${bind.add(new Date())}
        WHERE ${this.q('id')} = ${bind.add(id)} AND ${this.q('store_id')} = ${bind.add(this.storeId)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /** For the service, which needs an id before it writes bytes. */
  nextId(): string {
    return randomUUID();
  }
}
