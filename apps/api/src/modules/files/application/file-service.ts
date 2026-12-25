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

import { WORTH_A_TURN, inTurn } from '../../../core/http/in-turn';
import { BusyError } from '../../../core/http/large-bodies';
import { LiveContentError, mayPublish, type PublishRight } from '../../../core/entity-toolkit';
import { isMovie, withoutPrivateParts } from '../../../core/media';
import type { StoreId } from '@deservefirst/contracts';

import type { StorageProvider } from '../../../core/adapters';
import {
  DEFAULT_MAX_VIDEO_BYTES,
  FileRuleError,
  VERSION_LENGTH,
  asText,
  assertImageAllowed,
  assertUploadAllowed,
  cleanSvgInTurns,
  detectType,
  imageSizeOf,
  isHeic,
  isImage,
  isVideo,
  nameForType,
  storageKeyFor,
  versionOf,
  type FileFilter,
  type FileStatus,
  type FocalPoint,
  type StoredFile,
  type UploadLimits,
} from '../domain';
import type { FileChanges, FileQuery, SqlFileRepository } from '../infrastructure/sql-file.repository';
import { DrawingLine } from './drawing-line';
import type { FileUsage, LeftBehind, SpooledFile, StorageQuota, UploadSpool, UsageKind, UsageSource } from './ports';

/** How long a sender waits before it sends a file again that the server could not take. */
const AGAIN_S = 5;

/** A file as the admin needs it: the row, plus where the bytes answer. */
export interface FileView extends StoredFile {
  readonly url: string;
}

export interface FileDetail extends FileView {
  readonly usedIn: readonly FileUsage[];
  /** Readers see it somewhere this person may not change. */
  readonly locked: boolean;
}

export interface UploadCommand {
  readonly name: string;
  /** What the sender believes it is. Kept for callers; the bytes decide. */
  readonly mimeType?: string;
  readonly body: Buffer | SpooledFile;
  readonly alt?: string;
  /** Checked by the folder service, which holds the folder meanwhile. */
  readonly folderId?: string;
}

export interface FilePageQuery extends FileFilter {
  /** `any` and `none` ask whether it is used; a kind asks where. */
  readonly usedIn?: UsageKind | 'any' | 'none';
  readonly page?: number;
  readonly pageSize?: number;
  /** Only what lies directly in one of these; null is the top. */
  readonly folders?: readonly (string | null)[];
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
  readonly limits?: UploadLimits;
  /** Holds a video while it is replaced. */
  readonly spool?: UploadSpool;
  readonly leftBehind?: LeftBehind;
  /** Shared by every store, so that one drawing is cleaned at a time. */
  readonly drawings?: DrawingLine;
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
  readonly body: Buffer | SpooledFile;
  readonly bytes: number;
  readonly mimeType: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly version: string;
  readonly unchecked: boolean;
}

/** What somebody may do to the places that show a file. */
export interface FileRight extends PublishRight {
  /** Whether they run this kind of place: a product manager may change a product's picture. */
  readonly runs?: (kind: UsageKind) => boolean;
  /** Whether they may read this kind of place, and so be told what it is called. */
  readonly reads: (kind: UsageKind) => boolean;
}

/** That a file is in use is said to everybody who may see it; by what, only to who may read that. */
const asSeen = (usedIn: readonly FileUsage[], right: FileRight): readonly FileUsage[] =>
  usedIn.map((usage) => (right.reads(usage.kind) ? usage : { ...usage, title: null }));

const isLocked = (usedIn: readonly FileUsage[], right: FileRight): boolean =>
  !mayPublish(right) &&
  usedIn.some((usage) => usage.reach !== 'draft' && !right.runs?.(usage.kind));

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
    const query: FileQuery = { ...filter, ...(usedIn ? { ids: await this.idsUsedIn(usedIn) } : {}) };
    const total = await this.files.count(query);
    // A page past the end — the last file on it was just deleted — is the last one.
    const page = Math.min(Math.max(1, wantedPage ?? 1), Math.max(1, Math.ceil(total / pageSize)));
    const rows = await this.files.list({ ...query, limit: pageSize, offset: (page - 1) * pageSize });
    return { items: rows.map((row) => this.view(row)), total, page, pageSize };
  }

  private async idsUsedIn(usedIn: UsageKind | 'any' | 'none'): Promise<NonNullable<FileQuery['ids']>> {
    const sources = (this.ports.usage ?? []).filter(
      (source) => usedIn === 'any' || usedIn === 'none' || source.kind === usedIn,
    );
    const found = await Promise.all(sources.map((source) => source.find(this.storeId, null)));
    const ids = [...new Set(found.flat().map((usage) => usage.file))];
    return usedIn === 'none' ? { notIn: ids } : { in: ids };
  }

  async get(id: string): Promise<FileView | null> {
    const file = await this.files.get(id);
    return file ? this.view(file) : null;
  }

  async detail(id: string, right: FileRight): Promise<FileDetail> {
    const file = await this.existing(id);
    const [usage] = await this.usageOf([file]);
    return { ...this.view(file), usedIn: asSeen(usage!.usedIn, right), locked: isLocked(usage!.usedIn, right) };
  }

  /** What would lose its picture if these files went. */
  async usage(
    ids: readonly string[],
    right: FileRight,
  ): Promise<readonly { id: string; name: string; usedIn: readonly FileUsage[]; locked: boolean }[]> {
    return this.usageOfAll(await this.files.list({ ids: { in: bounded(ids) } }), right);
  }

  /** Changing a picture changes every page that shows it. */
  private async assertMayChange(file: StoredFile, right: FileRight): Promise<void> {
    if (mayPublish(right)) return;
    const [usage] = await this.usageOf([file]);
    if (!isLocked(usage!.usedIn, right)) return;
    throw shownOnSite();
  }

  private async usageOf(files: readonly StoredFile[]) {
    // A whole folder is quicker found by reading every use than by naming each file.
    const ids = files.length > MAX_BULK ? null : files.map((file) => file.id);
    const found = (
      await Promise.all((this.ports.usage ?? []).map((source) => source.find(this.storeId, ids)))
    ).flat();
    const uses = new Map<string, FileUsage[]>();
    for (const { file, ...usage } of found) uses.set(file, [...(uses.get(file) ?? []), usage]);
    return files.map((file) => ({ id: file.id, name: file.name, usedIn: uses.get(file.id) ?? [] }));
  }

  // --- for the folder service, which decides which files are meant -------------

  withIds(ids: readonly string[]): Promise<readonly StoredFile[]> {
    return this.files.withIds(ids);
  }

  inFolders(ids: readonly string[]): Promise<readonly StoredFile[]> {
    return this.files.list({ folders: ids });
  }

  async usageOfAll(files: readonly StoredFile[], right: FileRight) {
    if (files.length === 0) return [];
    return (await this.usageOf(files)).map((file) => ({
      ...file,
      usedIn: asSeen(file.usedIn, right),
      locked: isLocked(file.usedIn, right),
    }));
  }

  async assertMayChangeAll(files: readonly StoredFile[], right: FileRight): Promise<void> {
    if (mayPublish(right)) return;
    if ((await this.usageOfAll(files, right)).some((file) => file.locked)) throw shownOnSite();
  }

  /** The rows alone, which stops their addresses. Part of a transaction. */
  markDeleted(files: readonly StoredFile[]): Promise<void> {
    return this.files.softDeleteMany(files.map((file) => file.id));
  }

  /** The rest of deleting: a few files' bytes now, the others' by the job that looks for them. */
  async afterDeleting(files: readonly StoredFile[]): Promise<void> {
    if (files.length === 0) return;
    await this.ports.leftBehind?.forgetServed(this.storeId);
    for (const file of files.slice(0, MAX_BULK)) await this.erase(file);
    for (const file of files) await this.ports.emit?.('files.file.deleted', { fileId: file.id });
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
  private async read(name: string, received: Buffer | SpooledFile): Promise<Contents> {
    if (!Buffer.isBuffer(received)) {
      const mimeType = detectType(received.head, name);
      assertUploadAllowed({
        name, mimeType, bytes: received.size,
        limitBytes: this.ports.limits?.maxVideoBytes ?? DEFAULT_MAX_VIDEO_BYTES,
      });
      const film = await this.now('cleaning', async () => {
        if (!isMovie(mimeType!)) return { ...received, checked: false };
        if (!this.ports.spool) throw new Error('There is no place to clean a film in.');
        return this.ports.spool.clean(received);
      });
      return {
        body: film, bytes: film.size, mimeType: mimeType!,
        width: null, height: null, version: film.sha256.slice(0, VERSION_LENGTH), unchecked: !film.checked,
      };
    }
    const detect = () => detectType(received, name);
    const mimeType = received.byteLength > WORTH_A_TURN ? await inTurn(detect) : detect();
    assertUploadAllowed({ name, mimeType, bytes: received.byteLength, unreadablePhoto: isHeic(received) });
    const type = mimeType!;

    let body = received;
    let unchecked = false;
    let size: { width: number; height: number } | null;
    if (type === 'image/svg+xml') {
      const clean = await (this.ports.drawings ?? new DrawingLine()).run(this.storeId, async () => {
        return cleanSvgInTurns((await inTurn(() => asText(received))) ?? '');
      });
      if (!clean) throw new FileRuleError('That SVG could not be read.', 'files.error.svg');
      body = clean.body;
      size = clean.width && clean.height ? { width: clean.width, height: clean.height } : null;
    } else {
      // Where it was taken, and with whose camera, goes before anything is
      // stored. In the buffer it came in, so it is never held twice.
      const clean = () => withoutPrivateParts(type, received, { reuse: true });
      const cleaned = await this.now('cleaning', async () => (received.byteLength > WORTH_A_TURN ? inTurn(clean) : clean()));
      body = cleaned.body;
      // A film of a kind that nobody here can look into is not called clean.
      unchecked = !cleaned.checked || (isVideo(type) && !isMovie(type));
      size = imageSizeOf(type, body);
    }
    assertImageAllowed(size);
    return { body, bytes: body.byteLength, mimeType: type, width: size?.width ?? null, height: size?.height ?? null, version: versionOf(body), unchecked };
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

  private async write(key: string, body: Buffer | SpooledFile, mimeType: string): Promise<void> {
    await this.now('storing', async () => {
      if (Buffer.isBuffer(body)) await this.storage.put(this.storeId, key, body, mimeType);
      else await this.storage.putFile(this.storeId, key, body, mimeType);
    });
  }

  /**
   * What the server could not do now is asked for again. It is no fault of the
   * file, so nothing is stored and nothing is said about it.
   */
  private async now<T>(doing: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof FileRuleError || error instanceof BusyError) throw error;
      console.error(`[files] ${doing} an upload of store ${this.storeId} failed. It was refused, to be sent again.`, error);
      throw new BusyError(AGAIN_S);
    }
  }

  /** What is stored now, kept aside the way it will be put back if the edit fails. */
  private async keep(file: StoredFile): Promise<Buffer | SpooledFile | null> {
    if (!isVideo(file.mimeType) || !this.ports.spool) return this.storage.get(this.storeId, file.storageKey);
    const size = await this.storage.sizeOf(this.storeId, file.storageKey);
    if (!size) return null;
    const bytes = await this.storage.read(this.storeId, file.storageKey, { start: 0, end: size - 1 });
    return bytes ? this.ports.spool.receive(bytes, size) : null;
  }

  /** `around` holds what the row depends on while it is written. */
  async upload(
    command: UploadCommand,
    around: (insert: () => Promise<StoredFile>) => Promise<StoredFile> = (insert) => insert(),
  ): Promise<FileView> {
    // Before a byte is written anywhere: an upload that was going to be refused
    // should be refused while nothing has happened yet.
    const contents = await this.read(command.name, command.body);
    await this.assertRoomFor(contents.bytes);

    const id = this.files.nextId();
    const name = nameForType(command.name, contents.mimeType).slice(0, 255);
    const key = storageKeyFor(id, name, contents.mimeType);

    await this.write(key, contents.body, contents.mimeType);

    let created: StoredFile;
    try {
      created = await around(() => this.files.insert(id, {
        name,
        alt: altText(command.alt ?? ''),
        mimeType: contents.mimeType,
        sizeBytes: contents.bytes,
        storageKey: key,
        width: contents.width,
        height: contents.height,
        contentVersion: contents.version,
        unchecked: contents.unchecked,
        ...(command.folderId === undefined ? {} : { folderId: command.folderId }),
      }));
    } catch (error) {
      /**
       * The row failed, so the bytes must go.
       *
       * If the cleanup ALSO fails it is only logged: there is no row to try
       * again from, nobody was ever given the address, and throwing it would
       * replace the real reason the upload failed.
       */
      await this.storage.delete(this.storeId, key).catch((failure) => this.stillStored(id, failure));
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
  async replace(
    id: string,
    received: Buffer | SpooledFile,
    expectedVersion: number | undefined,
    right: FileRight,
  ): Promise<FileView> {
    const file = await this.existing(id);
    await this.assertMayChange(file, right);
    assertCurrent(file, expectedVersion);
    // Before anything else is asked of it: a text file is storable, only not
    // here, and "cannot be stored" would be the wrong refusal.
    const [head, bytes] = Buffer.isBuffer(received) ? [received, received.byteLength] : [received.head, received.size];
    if (bytes > 0 && detectType(head, file.name) !== file.mimeType) {
      throw new FileRuleError(
        'Choose a file of the same type as the one it replaces.', 'files.error.sameType',
      );
    }
    const contents = await this.read(file.name, received);
    await this.assertRoomFor(contents.bytes, file.sizeBytes);

    const previous = await this.keep(file);
    const facts = {
      sizeBytes: contents.bytes,
      width: contents.width,
      height: contents.height,
      contentVersion: contents.version,
      unchecked: contents.unchecked,
    };
    try {
      await this.write(file.storageKey, contents.body, contents.mimeType);
      await this.commit(file, { contents: facts }, async () => {
        // Deleted meanwhile: neither the new bytes nor the old may come back.
        if ((await this.files.get(id).catch(() => file)) === null) await this.erase(file, true);
        else if (previous) {
          await this.write(file.storageKey, previous, file.mimeType);
          await this.files.markUnclean(id);
        }
      });
    } finally {
      if (previous && !Buffer.isBuffer(previous)) await previous.discard();
    }
    await this.ports.emit?.('files.file.replaced', { fileId: id });
    return this.view({ ...file, ...facts, version: file.version + 1 });
  }

  /**
   * What a file is called and how it is described. None of it moves the bytes:
   * the address was settled at upload, so nothing that shows the file has to be
   * found and rewritten, and nothing can be missed.
   */
  async describe(
    id: string,
    fields: { readonly name?: string; readonly alt?: string; readonly focalPoint?: FocalPoint | null },
    expectedVersion: number | undefined,
    right: FileRight,
  ): Promise<FileView> {
    const file = await this.existing(id);
    await this.assertMayChange(file, right);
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
    const changes = {
      ...(name === file.name ? {} : { name }),
      ...(fields.alt === undefined ? {} : { alt: altText(fields.alt) }),
      ...(fields.focalPoint === undefined ? {} : { focalPoint: fields.focalPoint }),
    };
    await this.commit(file, changes);
    return this.view({ ...file, ...changes, version: file.version + 1 });
  }

  /** The row's half of a write; `undo` puts the bytes back if it does not land. */
  private async commit(file: StoredFile, changes: FileChanges, undo = async (): Promise<void> => undefined): Promise<void> {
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
   *
   * The row goes first and is what stops the address, so storage refusing is
   * not a reason to tell the merchant this failed. The bytes are tried again.
   */
  async remove(id: string, right: FileRight): Promise<void> {
    const file = await this.existing(id);
    await this.assertMayChange(file, right);

    await this.files.softDelete(id);
    await this.ports.leftBehind?.forgetServed(this.storeId);
    await this.erase(file);
    await this.ports.emit?.('files.file.deleted', { fileId: id });
  }

  /** The bytes of a file whose row is deleted. True when they are gone. */
  private async erase(file: StoredFile, cameBack = false): Promise<boolean> {
    try {
      if (cameBack) {
        await this.files.markBytes(file.id, 'removing');
        await this.ports.leftBehind?.forgetServed(this.storeId);
      }
      await this.storage.delete(this.storeId, file.storageKey);
      await this.files.markBytes(file.id, 'removed');
      return true;
    } catch (error) {
      this.stillStored(file.id, error);
      return false;
    }
  }

  private stillStored(id: string, error: unknown): void {
    this.ports.leftBehind?.warn(`[files] storage did not remove deleted file ${id} of store ${this.storeId}`, error);
  }

  /**
   * Tries again to remove what storage kept. One that fails goes to the back of
   * the line, so a few that never succeed do not hold up the rest.
   */
  async removeLeftBehind(limit = 1000): Promise<{ removed: number; failed: number }> {
    let removed = 0;
    let failed = 0;
    for (const file of await this.files.leftBehind(limit)) {
      if (await this.erase(file)) removed += 1;
      else {
        failed += 1;
        await this.files.markBytes(file.id, 'removing');
      }
    }
    return { removed, failed };
  }

  /** Each on its own, so one that is already gone does not keep the rest. */
  async removeMany(
    ids: readonly string[],
    right: FileRight,
  ): Promise<{ deleted: readonly string[]; failed: readonly string[] }> {
    const deleted: string[] = [];
    const failed: string[] = [];
    for (const id of new Set(bounded(ids))) {
      try {
        await this.remove(id, right);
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

const shownOnSite = (): LiveContentError =>
  new LiveContentError(
    'This file is shown on your site, so only somebody who may publish can change or delete it.',
    'content.live.file',
  );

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
