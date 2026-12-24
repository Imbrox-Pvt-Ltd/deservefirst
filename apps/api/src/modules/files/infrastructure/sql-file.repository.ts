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

import { Query, and, as, col, compare, contains, inList, isNull, like, never, not, now, or, sum } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { CLEANED, NOT_CHECKED, SELDOM, TYPES_TO_CLEAN, fileIdOfKey, triesSeldom, type FileFilter, type FileStatus, type FocalPoint, type StoredFile } from '../domain';

interface Row extends Record<string, unknown> {}

export interface NewFileRow {
  readonly name: string;
  readonly alt: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly storageKey: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly contentVersion: string;
  /** Part of the bytes could not be read, and may hold a position. */
  readonly unchecked: boolean;
  readonly folderId?: string | null;
}

/** What an edit may change. Never the key: the address is for good. */
export interface FileChanges {
  readonly name?: string;
  readonly alt?: string;
  readonly focalPoint?: FocalPoint | null;
  readonly contents?: Pick<NewFileRow, 'sizeBytes' | 'width' | 'height' | 'contentVersion' | 'unchecked'>;
}

/** The library's filter, plus what the usage question narrowed it to. */
export interface FileQuery extends FileFilter {
  /** Files to keep, or to leave out — the answer to "used in". */
  readonly ids?: { readonly in: readonly string[] } | { readonly notIn: readonly string[] };
  /** Only what lies directly in one of these; null is the top. */
  readonly folders?: readonly (string | null)[];
  readonly limit?: number;
  readonly offset?: number;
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
      version: Number(row.version ?? 1),
      contentVersion: row.content_version ? String(row.content_version) : null,
      clean: Number(row.cleaned ?? 0) > 0,
      unchecked: Number(row.cleaned ?? 0) === NOT_CHECKED,
      focalPoint:
        row.focal_x === null || row.focal_x === undefined || row.focal_y === null || row.focal_y === undefined
          ? null
          : { x: Number(row.focal_x), y: Number(row.focal_y) },
      folderId: row.folder_id ? String(row.folder_id) : null,
    };
  }

  /**
   * The library, newest first.
   *
   * `status` is a filter rather than a default of "everything": the archived
   * view exists precisely so archived files are somewhere, and mixing them into
   * the main grid would make archiving look like it did nothing.
   */
  async list(options: FileQuery = {}): Promise<readonly StoredFile[]> {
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
      'name-desc': ['name', 'DESC'],
      largest: ['size_bytes', 'DESC'],
      smallest: ['size_bytes', 'ASC'],
    }[options.sort ?? 'newest'] as [string, 'ASC' | 'DESC'];

    // The id settles ties, or a page boundary inside one repeats a file.
    const query = this.matching(options).orderBy(order[0], order[1]).orderBy('id', order[1]);
    if (options.limit !== undefined) query.limit(options.limit).offset(options.offset ?? 0);
    return (await query.get()).map((row) => this.toFile(row));
  }

  /** The files a page names: those that are there, and the ids of those that were deleted. */
  async onPage(ids: readonly string[]): Promise<{ readonly files: readonly StoredFile[]; readonly deleted: ReadonlySet<string> }> {
    const rows = ids.length === 0 ? [] : await this.files().whereIn('id', [...ids]).get();
    const gone = (row: Row) => row.deleted_at !== null && row.deleted_at !== undefined;
    return {
      files: rows.filter((row) => !gone(row)).map((row) => this.toFile(row)),
      deleted: new Set(rows.filter(gone).map((row) => String(row.id))),
    };
  }

  async count(options: FileQuery = {}): Promise<number> {
    return this.matching(options).count();
  }

  private matching(options: FileQuery) {
    const query = this.files().whereNull('deleted_at');
    if (options.status) query.where('status', options.status);

    /**
     * By mime prefix rather than by extension: the prefix is what the screen
     * already branches on when it decides between a picture and a badge.
     */
    const images = like(col('mime_type'), 'image/%');
    const videos = like(col('mime_type'), 'video/%');
    if (options.kind === 'image') query.whereCondition(images);
    if (options.kind === 'video') query.whereCondition(videos);
    if (options.kind === 'document') query.whereCondition(not(or(images, videos)));

    if (options.minBytes !== undefined) query.whereCondition(compare(col('size_bytes'), '>=', options.minBytes));
    if (options.maxBytes !== undefined) query.whereCondition(compare(col('size_bytes'), '<=', options.maxBytes));
    if (options.alt === 'missing') query.whereCondition(or(isNull(col('alt')), compare(col('alt'), '=', '')));
    if (options.alt === 'present') query.where('alt', '<>', '');

    if (options.search && options.search.trim() !== '') {
      // Name and alt together: somebody searching "logo" means the picture,
      // and half the time the word they remember is in the description.
      const term = options.search.trim();
      query.whereCondition(or(contains('name', term), contains('alt', term)));
    }

    if (options.folders) {
      const named = options.folders.filter((id): id is string => id !== null);
      const top = named.length < options.folders.length ? [isNull(col('folder_id'))] : [];
      query.whereCondition(or(...top, ...(named.length > 0 ? [inList(col('folder_id'), named)] : [])));
    }

    if (options.ids) {
      const wanted = 'in' in options.ids;
      const ids = 'in' in options.ids ? options.ids.in : options.ids.notIn;
      if (ids.length > 0) {
        const listed = inList(col('id'), ids);
        query.whereCondition(wanted ? listed : not(listed));
      } else if (wanted) {
        query.whereCondition(never());
      }
    }
    return query;
  }

  /** What the store's live files weigh, for the quota. */
  async totalBytes(): Promise<number> {
    const [row] = await this.files().select(as(sum('size_bytes'), 'total')).whereNull('deleted_at').get();
    return Number(row?.total ?? 0);
  }

  /**
   * The file an address names. By the id in it, because a file renamed before
   * addresses were permanent is kept under another name than the one asked for.
   */
  async getByAddress(key: string): Promise<StoredFile | null> {
    const id = fileIdOfKey(key);
    if (id) return this.get(id);
    const row = await this.files().where('storage_key', key).whereNull('deleted_at').first();
    return row ? this.toFile(row) : null;
  }

  async get(id: string): Promise<StoredFile | null> {
    const row = await this.files().where('id', id).whereNull('deleted_at').first();
    return row ? this.toFile(row) : null;
  }

  async withIds(ids: readonly string[]): Promise<readonly StoredFile[]> {
    if (ids.length === 0) return [];
    return (await this.files().whereIn('id', [...ids]).whereNull('deleted_at').get()).map((row) => this.toFile(row));
  }

  /** Every file with one of these names. A name may be on several. */
  async named(names: readonly string[]): Promise<readonly StoredFile[]> {
    if (names.length === 0) return [];
    return (await this.files().whereIn('name', [...names]).whereNull('deleted_at').get()).map((row) => this.toFile(row));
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
        content_version: file.contentVersion,
        cleaned: file.unchecked ? NOT_CHECKED : CLEANED,
        status: 'ready',
        folder_id: file.folderId ?? null,
      },
    ]);

    const created = await this.get(id);
    if (!created) throw new Error('The file row vanished immediately after it was written.');
    return created;
  }

  /**
   * One edit, if nobody else made one first.
   *
   * The version is in the WHERE, so two people saving at once cannot both win.
   * False means the row moved on and nothing was written.
   */
  async change(id: string, expectedVersion: number, changes: FileChanges): Promise<boolean> {
    const affected = await this.files()
      .where('id', id)
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({
        ...(changes.name === undefined ? {} : { name: changes.name }),
        ...(changes.alt === undefined ? {} : { alt: changes.alt }),
        ...(changes.focalPoint === undefined
          ? {}
          : { focal_x: changes.focalPoint?.x ?? null, focal_y: changes.focalPoint?.y ?? null }),
        ...(changes.contents === undefined
          ? {}
          : {
              size_bytes: changes.contents.sizeBytes,
              width: changes.contents.width,
              height: changes.contents.height,
              content_version: changes.contents.contentVersion,
              cleaned: changes.contents.unchecked ? NOT_CHECKED : CLEANED,
            }),
        version: expectedVersion + 1,
        updated_at: new Date(),
      });
    return affected > 0;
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
    await this.files().where('id', id).update({ deleted_at: new Date(), status: 'removing', updated_at: new Date() });
  }

  /** The same for all that a folder held. */
  async softDeleteMany(ids: readonly string[]): Promise<void> {
    const at = new Date();
    for (let from = 0; from < ids.length; from += 500) {
      await this.files().whereIn('id', ids.slice(from, from + 500)).whereNull('deleted_at')
        .update({ deleted_at: at, status: 'removing', updated_at: at });
    }
  }

  /** What became of a deleted file's bytes, in the status a live file no longer needs. */
  async markBytes(id: string, status: 'removing' | 'removed'): Promise<void> {
    await this.files().where('id', id).whereNotNull('deleted_at').update({ status, updated_at: new Date() });
  }

  /**
   * Deleted files whose bytes are not known to be gone, longest waiting first.
   * Anything but `removed` counts, so files deleted before this was recorded do.
   */
  async leftBehind(limit: number): Promise<readonly StoredFile[]> {
    const rows = await this.files()
      .whereNotNull('deleted_at').where('status', '<>', 'removed')
      .orderBy('updated_at', 'ASC').limit(limit).get();
    return rows.map((row) => this.toFile(row));
  }

  async isLeftBehind(key: string): Promise<boolean> {
    return (await this.files().where('storage_key', key)
      .whereNotNull('deleted_at').where('status', '<>', 'removed').first()) !== null;
  }

  /** Files stored before uploads were cleaned, the oldest first. */
  async toClean(limit: number): Promise<readonly (StoredFile & { readonly tries: number })[]> {
    const rows = await this.files()
      .whereNull('deleted_at')
      .whereIn('mime_type', [...TYPES_TO_CLEAN])
      .whereCondition(waitsForCleaning())
      .orderBy('created_at', 'ASC').orderBy('id', 'ASC').limit(limit).get();
    return rows.map((row) => this.toWaiting(row));
  }

  /** The file at this address, if it still waits to be cleaned. */
  async waitingAt(key: string): Promise<(StoredFile & { readonly tries: number }) | null> {
    const id = fileIdOfKey(key);
    const row = await this.files().where(id ? 'id' : 'storage_key', id ?? key)
      .whereNull('deleted_at').whereCondition(waitsForCleaning()).first();
    return row ? this.toWaiting(row) : null;
  }

  private toWaiting(row: Row): StoredFile & { readonly tries: number } {
    return { ...this.toFile(row), tries: Math.max(0, -Number(row.cleaned ?? 0)) };
  }

  /**
   * Says what a file's bytes are about to be, if nobody changed it meanwhile.
   *
   * Counts as an edit, so a replacement under way loses and is asked for again
   * instead of being written over by an older picture.
   */
  async claim(file: StoredFile, sizeBytes: number, contentVersion: string): Promise<boolean> {
    return (await this.files().where('id', file.id).where('version', file.version).whereNull('deleted_at').update({
      size_bytes: sizeBytes, content_version: contentVersion, version: file.version + 1,
    })) > 0;
  }

  /** `CLEANED`, `NOT_CHECKED`, or how many tries failed as a number below zero. Only while the file is still at this version. */
  async markCleaned(id: string, version: number, cleaned: number): Promise<void> {
    await this.files().where('id', id).where('version', version).update({ cleaned: Math.max(cleaned, SELDOM) });
  }

  /** Bytes put back after a failed replacement may be older than the cleaning. */
  async markUnclean(id: string): Promise<void> {
    await this.files().where('id', id).update({ cleaned: null });
  }

  /** For the service, which needs an id before it writes bytes. */
  nextId(): string {
    return randomUUID();
  }
}

/** Not cleaned yet. One that failed often waits for its minutes, and is never given up. */
export const waitsForCleaning = (now = new Date()) =>
  or(isNull(col('cleaned')), and(compare(col('cleaned'), '<', 0), compare(col('cleaned'), triesSeldom(now) ? '>=' : '>', SELDOM)));
