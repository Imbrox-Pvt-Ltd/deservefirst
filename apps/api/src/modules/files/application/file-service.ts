/**
 * Files · application/file-service.ts
 * Uploading, describing, replacing and deleting a file.
 *
 * The whole of this file is about one thing: an upload writes to two places,
 * and either can fail. Bytes without a row are an object nothing lists and
 * nothing can ever delete — it just sits in the bucket costing money. A row
 * without bytes is a thumbnail that never loads and a merchant who thinks the
 * library is broken.
 *
 * So the order is fixed and the failure is undone: validate, write bytes, write
 * the row, and if the row fails, put the bytes back as they were. That last
 * step is what makes this a transaction in the only sense available across two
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
  FileRuleError,
  asText,
  assertImageAllowed,
  assertUploadAllowed,
  cleanSvgInTurns,
  detectType,
  imageSizeOf,
  isHeic,
  isImage,
  nameForType,
  storageKeyFor,
  versionOf,
  type FileFilter,
  type FileStatus,
  type FocalPoint,
  type StoredFile,
} from '../domain';
import type { FileChanges, FileQuery, SqlFileRepository } from '../infrastructure/sql-file.repository';
import { fileNameOfKey, type FileUsage, type StorageQuota, type UsageKind, type UsageSource } from './ports';

/** A file as the admin needs it: the row, plus where the bytes answer. */
export interface FileView extends StoredFile {
  readonly url: string;
}

export interface FileDetail extends FileView {
  readonly usedIn: readonly FileUsage[];
}

export interface UploadCommand {
  readonly name: string;
  /** What the sender believes it is. Kept for callers; the bytes decide. */
  readonly mimeType?: string;
  readonly body: Buffer;
  readonly alt?: string;
}

export interface FilePageQuery extends FileFilter {
  /** `any` and `none` ask whether it is used; a kind asks where. */
  readonly usedIn?: UsageKind | 'any' | 'none';
  readonly page?: number;
  readonly pageSize?: number;
}

export interface FilePage {
  readonly items: readonly FileView[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface FileServicePorts {
  readonly usage?: readonly UsageSource[];
  readonly quota?: StorageQuota;
  readonly emit?: (
    type: 'files.file.uploaded' | 'files.file.replaced' | 'files.file.deleted',
    payload: Readonly<Record<string, unknown>>,
  ) => Promise<void>;
}

const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
/** One bulk request; the screen works in pages no larger than this. */
export const MAX_BULK = 100;

interface Contents {
  readonly body: Buffer;
  readonly mimeType: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly version: string;
}

export class FileService {
  constructor(
    private readonly storeId: StoreId,
    private readonly files: SqlFileRepository,
    private readonly storage: StorageProvider,
    /** How a stored key becomes a URL. Configuration owns the answer, not a screen. */
    private readonly urlFor: (storeId: StoreId, key: string, version: string | null) => string,
    private readonly ports: FileServicePorts = {},
  ) {}

  private view(file: StoredFile): FileView {
    return { ...file, url: this.urlFor(this.storeId, file.storageKey, file.contentVersion) };
  }

  private async existing(id: string): Promise<StoredFile> {
    const file = await this.files.get(id);
    if (!file) throw notFound();
    return file;
  }

  async list(options: FileFilter = {}): Promise<readonly FileView[]> {
    return (await this.files.list(options)).map((row) => this.view(row));
  }

  /** One page of the library, with how many files matched in all. */
  async page(options: FilePageQuery = {}): Promise<FilePage> {
    const { usedIn, page: wantedPage, pageSize: wantedSize, ...filter } = options;
    const pageSize = Math.min(Math.max(1, wantedSize ?? PAGE_SIZE), MAX_PAGE_SIZE);
    const query: FileQuery = { ...filter, ...(usedIn ? { keys: await this.keysUsedIn(usedIn) } : {}) };
    const total = await this.files.count(query);
    // A page past the end — the last file on it was just deleted — is the last one.
    const page = Math.min(Math.max(1, wantedPage ?? 1), Math.max(1, Math.ceil(total / pageSize)));
    const rows = await this.files.list({ ...query, limit: pageSize, offset: (page - 1) * pageSize });
    return { items: rows.map((row) => this.view(row)), total, page, pageSize };
  }

  private async keysUsedIn(usedIn: UsageKind | 'any' | 'none'): Promise<NonNullable<FileQuery['keys']>> {
    const sources = (this.ports.usage ?? []).filter(
      (source) => usedIn === 'any' || usedIn === 'none' || source.kind === usedIn,
    );
    const found = await Promise.all(sources.map((source) => source.find(this.storeId, null)));
    const keys = [...new Set(found.flat().map((usage) => `files/${usage.file}`))];
    return usedIn === 'none' ? { notIn: keys } : { in: keys };
  }

  async get(id: string): Promise<FileView | null> {
    const file = await this.files.get(id);
    return file ? this.view(file) : null;
  }

  async detail(id: string): Promise<FileDetail> {
    const file = await this.existing(id);
    const [usage] = await this.usageOf([file]);
    return { ...this.view(file), usedIn: usage!.usedIn };
  }

  /** What would lose its picture if these files went. */
  async usage(ids: readonly string[]): Promise<readonly { id: string; name: string; usedIn: readonly FileUsage[] }[]> {
    return this.usageOf(await this.files.list({ keys: { in: await this.keysOf(ids) } }));
  }

  private async keysOf(ids: readonly string[]): Promise<readonly string[]> {
    const files = await Promise.all(bounded(ids).map((id) => this.files.get(id)));
    return files.flatMap((file) => (file ? [file.storageKey] : []));
  }

  private async usageOf(files: readonly StoredFile[]) {
    const names = files.map((file) => fileNameOfKey(file.storageKey));
    const found = (
      await Promise.all((this.ports.usage ?? []).map((source) => source.find(this.storeId, names)))
    ).flat();
    return files.map((file, index) => ({
      id: file.id,
      name: file.name,
      usedIn: found
        .filter((usage) => usage.file === names[index])
        .map(({ file: _file, ...usage }) => usage),
    }));
  }

  /** How full the store is, and what this install can do with an image. */
  async storageUsed(): Promise<{ usedBytes: number; quotaBytes: number | null }> {
    const [usedBytes, quotaBytes] = await Promise.all([
      this.files.totalBytes(),
      this.ports.quota?.(this.storeId) ?? null,
    ]);
    return { usedBytes, quotaBytes };
  }

  /**
   * What will be stored, or the reason it will not be.
   *
   * Everything about the contents comes from the contents. The sender's type
   * and extension are how a page called `photo.png` gets served as a page.
   */
  private async read(name: string, received: Buffer): Promise<Contents> {
    const mimeType = detectType(received, name);
    assertUploadAllowed({ name, mimeType, bytes: received.byteLength, unreadablePhoto: isHeic(received) });
    const type = mimeType!;

    let body = received;
    let size: { width: number; height: number } | null;
    if (type === 'image/svg+xml') {
      const clean = await cleanSvgInTurns(asText(received) ?? '');
      if (!clean) throw new FileRuleError('That SVG could not be read.', 'files.error.svg');
      body = clean.body;
      size = clean.width && clean.height ? { width: clean.width, height: clean.height } : null;
    } else size = imageSizeOf(type, body);
    assertImageAllowed(size);
    return { body, mimeType: type, width: size?.width ?? null, height: size?.height ?? null, version: versionOf(body) };
  }

  /** `freed` is what the write gives back, when it replaces something. */
  private async assertRoomFor(bytes: number, freed = 0): Promise<void> {
    const limit = (await this.ports.quota?.(this.storeId)) ?? null;
    if (limit === null) return;
    if ((await this.files.totalBytes()) - freed + bytes > limit) {
      throw new FileRuleError(
        'This store has no room left for that file. Delete files you no longer need, then try again.',
        'files.error.quota',
      );
    }
  }

  async upload(command: UploadCommand): Promise<FileView> {
    // Before a byte is written anywhere: an upload that was going to be refused
    // should be refused while nothing has happened yet.
    const contents = await this.read(command.name, command.body);
    await this.assertRoomFor(contents.body.byteLength);

    const id = this.files.nextId();
    const name = nameForType(command.name, contents.mimeType).slice(0, 255);
    const key = storageKeyFor(id, name, contents.mimeType);

    await this.storage.put(this.storeId, key, contents.body, contents.mimeType);

    let created: StoredFile;
    try {
      created = await this.files.insert(id, {
        name,
        alt: altText(command.alt ?? ''),
        mimeType: contents.mimeType,
        sizeBytes: contents.body.byteLength,
        storageKey: key,
        width: contents.width,
        height: contents.height,
        contentVersion: contents.version,
      });
    } catch (error) {
      /**
       * The row failed, so the bytes must go.
       *
       * Best-effort on purpose: if the cleanup ALSO fails there is nothing
       * useful left to do, and throwing the cleanup's error would replace the
       * real reason the upload failed with a second, less relevant one.
       */
      await this.storage.delete(this.storeId, key).catch(() => undefined);
      throw error;
    }
    await this.ports.emit?.('files.file.uploaded', { fileId: id, mimeType: created.mimeType });
    return this.view(created);
  }

  /**
   * New bytes at the same address, so every post that shows the file shows the
   * new one. The same kind only: the address ends in the type's extension, and
   * the type is served from it.
   */
  async replace(id: string, received: Buffer, expectedVersion?: number): Promise<FileView> {
    const file = await this.existing(id);
    assertCurrent(file, expectedVersion);
    // Before anything else is asked of it: a text file is storable, only not
    // here, and "cannot be stored" would be the wrong refusal.
    if (received.byteLength > 0 && detectType(received, file.name) !== file.mimeType) {
      throw new FileRuleError(
        'Choose a file of the same type as the one it replaces.', 'files.error.sameType',
      );
    }
    const contents = await this.read(file.name, received);
    await this.assertRoomFor(contents.body.byteLength, file.sizeBytes);

    const previous = await this.storage.get(this.storeId, file.storageKey);
    await this.storage.put(this.storeId, file.storageKey, contents.body, contents.mimeType);
    const facts = {
      sizeBytes: contents.body.byteLength,
      width: contents.width,
      height: contents.height,
      contentVersion: contents.version,
    };
    await this.commit(file, { contents: facts }, async () => {
      if (previous) await this.storage.put(this.storeId, file.storageKey, previous, file.mimeType);
    });
    await this.ports.emit?.('files.file.replaced', { fileId: id });
    return this.view({ ...file, ...facts, version: file.version + 1 });
  }

  /**
   * A new name moves the file, because the name is part of its address. The
   * old address stops answering — the screen says so, and lists what shows the
   * file, before this is called.
   */
  async describe(
    id: string,
    fields: { readonly name?: string; readonly alt?: string; readonly focalPoint?: FocalPoint | null },
    expectedVersion?: number,
  ): Promise<FileView> {
    const file = await this.existing(id);
    assertCurrent(file, expectedVersion);
    if (fields.name !== undefined && fields.name.trim() === '') {
      throw new FileRuleError('A file needs a name.', 'files.error.name');
    }
    if (fields.focalPoint) {
      const { x, y } = fields.focalPoint;
      const valid = [x, y].every((edge) => Number.isInteger(edge) && edge >= 0 && edge <= 100);
      if (!valid || !isImage(file.mimeType)) {
        throw new FileRuleError('That focal point is not on the image.', 'files.error.focalPoint');
      }
    }
    const name = fields.name === undefined ? file.name : nameForType(fields.name, file.mimeType).slice(0, 255);
    const key = name === file.name ? file.storageKey : storageKeyFor(id, name, file.mimeType);
    const moved = key !== file.storageKey;
    if (moved) {
      const body = await this.storage.get(this.storeId, file.storageKey);
      if (!body) throw notFound();
      await this.storage.put(this.storeId, key, body, file.mimeType);
    }
    const changes = {
      ...(name === file.name ? {} : { name }),
      ...(moved ? { storageKey: key } : {}),
      ...(fields.alt === undefined ? {} : { alt: altText(fields.alt) }),
      ...(fields.focalPoint === undefined ? {} : { focalPoint: fields.focalPoint }),
    };
    await this.commit(file, changes, async () => {
      if (moved) await this.storage.delete(this.storeId, key);
    });
    // Last, so there is no moment when neither address answers.
    if (moved) await this.storage.delete(this.storeId, file.storageKey).catch(() => undefined);
    return this.view({ ...file, ...changes, version: file.version + 1 });
  }

  /** The row's half of a write; `undo` puts the bytes back if it does not land. */
  private async commit(file: StoredFile, changes: FileChanges, undo: () => Promise<void>): Promise<void> {
    let landed: boolean;
    try {
      landed = await this.files.change(file.id, file.version, changes);
    } catch (error) {
      await undo().catch(() => undefined);
      throw error;
    }
    if (landed) return;
    await undo().catch(() => undefined);
    throw changedElsewhere();
  }

  /**
   * Archive and restore. NOT delete — the file keeps its bytes and its URL, so
   * anything already pointing at it keeps working (§4.7).
   */
  async setStatus(id: string, status: FileStatus): Promise<FileView> {
    const file = await this.existing(id);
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
    const file = await this.existing(id);

    await this.files.softDelete(id);
    try {
      await this.storage.delete(this.storeId, file.storageKey);
    } catch {
      // The row is already gone from every view. An orphaned object is a
      // cleanup job's problem, not a reason to tell the merchant this failed.
    }
    await this.ports.emit?.('files.file.deleted', { fileId: id });
  }

  /** Each on its own, so one that is already gone does not keep the rest. */
  async removeMany(ids: readonly string[]): Promise<{ deleted: readonly string[]; failed: readonly string[] }> {
    const deleted: string[] = [];
    const failed: string[] = [];
    for (const id of new Set(bounded(ids))) {
      try {
        await this.remove(id);
        deleted.push(id);
      } catch {
        failed.push(id);
      }
    }
    return { deleted, failed };
  }
}

/** Refuses an edit made from a page somebody else has since changed. */
function assertCurrent(file: StoredFile, expectedVersion: number | undefined): void {
  if (expectedVersion !== undefined && expectedVersion !== file.version) throw changedElsewhere();
}

function changedElsewhere(): Error {
  return Object.assign(new Error('Someone else changed this file. Reload it, then try again.'), {
    status: 409,
    code: 'conflict',
    reason: 'files.error.conflict',
  });
}

/** One line, and no longer than the column that holds it. */
const altText = (value: string): string => value.trim().replace(/\s+/g, ' ').slice(0, 255);

function bounded(ids: readonly string[]): readonly string[] {
  if (ids.length > MAX_BULK) {
    throw new FileRuleError(
      `Choose ${MAX_BULK} files or fewer at a time.`, 'files.error.bulk', { count: MAX_BULK },
    );
  }
  return ids;
}

function notFound(): Error {
  return Object.assign(new Error('That file does not exist.'), {
    status: 404,
    code: 'not_found',
    reason: 'files.error.missing',
  });
}
