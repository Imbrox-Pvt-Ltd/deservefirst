/**
 * Files · application/file-service.ts
 * Uploading, describing, archiving and deleting a file.
 *
 * The whole of this file is about one thing: an upload writes to two places,
 * and either can fail. Bytes without a row are an object nothing lists and
 * nothing can ever delete — it just sits in the bucket costing money. A row
 * without bytes is a thumbnail that never loads and a merchant who thinks the
 * library is broken.
 *
 * So the order is fixed and the failure is undone: validate, write bytes, write
 * the row, and if the row fails, remove the bytes we just wrote. That last step
 * is what makes this a transaction in the only sense available across two
 * systems that do not share one (§4.7 atomic writes).
 *
 * The service never learns which backend it is talking to. It holds a
 * `StorageProvider`, and whether that is a disk or a bucket is settled by
 * configuration before this is constructed (§4.6).
 * Layer: application.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { StorageProvider } from '../../../core/adapters';
import {
  assertUploadAllowed,
  imageSizeOf,
  storageKeyFor,
  type FileKind,
  type FileSort,
  type FileStatus,
  type StoredFile,
} from '../domain';
import type { SqlFileRepository } from '../infrastructure/sql-file.repository';

/** A file as the admin needs it: the row, plus where the bytes answer. */
export interface FileView extends StoredFile {
  readonly url: string;
}

export interface UploadCommand {
  readonly name: string;
  readonly mimeType: string;
  readonly body: Buffer;
  readonly alt?: string;
}

export class FileService {
  constructor(
    private readonly storeId: StoreId,
    private readonly files: SqlFileRepository,
    private readonly storage: StorageProvider,
    /** How a stored key becomes a URL. The provider owns the answer, not a screen. */
    private readonly urlFor: (storeId: StoreId, key: string) => string,
  ) {}

  private view(file: StoredFile): FileView {
    return { ...file, url: this.urlFor(this.storeId, file.storageKey) };
  }

  async list(
    options: { status?: FileStatus; search?: string; kind?: FileKind; sort?: FileSort } = {},
  ): Promise<readonly FileView[]> {
    const rows = await this.files.list(options);
    return rows.map((row) => this.view(row));
  }

  async get(id: string): Promise<FileView | null> {
    const file = await this.files.get(id);
    return file ? this.view(file) : null;
  }

  async upload(command: UploadCommand): Promise<FileView> {
    // Before a byte is written anywhere: an upload that was going to be refused
    // should be refused while nothing has happened yet.
    assertUploadAllowed({
      name: command.name,
      mimeType: command.mimeType,
      bytes: command.body.byteLength,
    });

    const id = this.files.nextId();
    const key = storageKeyFor(id, command.name);
    const size = imageSizeOf(command.mimeType, command.body);

    await this.storage.put(this.storeId, key, command.body, command.mimeType);

    try {
      const created = await this.files.insert(id, {
        name: command.name.trim(),
        alt: (command.alt ?? '').trim(),
        mimeType: command.mimeType,
        sizeBytes: command.body.byteLength,
        storageKey: key,
        width: size?.width ?? null,
        height: size?.height ?? null,
      });
      return this.view(created);
    } catch (error) {
      /**
       * The row failed, so the bytes must go.
       *
       * Best-effort on purpose: if the cleanup ALSO fails there is nothing
       * useful left to do, and throwing the cleanup's error would replace the
       * real reason the upload failed with a second, less relevant one.
       */
      try {
        await this.storage.delete(this.storeId, key);
      } catch {
        // Left deliberately silent; the original error is the one that matters.
      }
      throw error;
    }
  }

  async setAlt(id: string, alt: string): Promise<FileView> {
    const file = await this.files.get(id);
    if (!file) throw notFound();
    await this.files.setAlt(id, alt.trim());
    return this.view({ ...file, alt: alt.trim() });
  }

  /**
   * Archive and restore. NOT delete — the file keeps its bytes and its URL, so
   * anything already pointing at it keeps working (§4.7).
   */
  async setStatus(id: string, status: FileStatus): Promise<FileView> {
    const file = await this.files.get(id);
    if (!file) throw notFound();
    await this.files.setStatus(id, status);
    return this.view({ ...file, status });
  }

  /**
   * Delete: the bytes go, the row is marked deleted.
   *
   * The row survives so the library can still answer "what happened to that
   * image" rather than forgetting it existed. The bytes do not, because the
   * merchant asked for them to be gone and leaving them in the bucket while
   * telling somebody they were deleted is the lie §4.7 is about.
   */
  async remove(id: string): Promise<void> {
    const file = await this.files.get(id);
    if (!file) throw notFound();

    await this.files.softDelete(id);
    try {
      await this.storage.delete(this.storeId, file.storageKey);
    } catch {
      // The row is already gone from every view. An orphaned object is a
      // cleanup job's problem, not a reason to tell the merchant this failed.
    }
  }
}

function notFound(): Error {
  return Object.assign(new Error('That file does not exist.'), {
    status: 404,
    code: 'not_found',
  });
}
