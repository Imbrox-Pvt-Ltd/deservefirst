/**
 * Files · domain/folder.ts
 * Folders of the library: what one may be called, how many there may be, and
 * where one may go.
 *
 * A folder is an order for people. It is no part of a file's address, so moving
 * a file, or a folder with files in it, changes nothing a reader sees.
 * Layer: domain.
 */

import { createHash } from 'node:crypto';

/** Files and folders directly in one folder. The top holds any number. */
export const MAX_IN_FOLDER = 1_000;
/** Everything below one folder of the top. */
export const MAX_IN_TREE = 10_000;
export const MAX_FOLDERS = 10_000;
export const MAX_FOLDER_NAME = 255;

export interface Folder {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export class FolderError extends Error {
  constructor(
    message: string,
    readonly reason: string,
    readonly status = 422,
    readonly code = 'validation_failed',
    readonly params: Readonly<Record<string, string | number>> = {},
  ) {
    super(message);
    this.name = 'FolderError';
  }
}

export const folderMissing = () =>
  new FolderError('That folder no longer exists.', 'files.folder.error.missing', 404, 'not_found');
export const folderTaken = (name: string) =>
  new FolderError('There is already a folder with that name here.', 'files.folder.error.taken', 409, 'conflict', { name });
export const folderChanged = () =>
  new FolderError('What is in this folder has changed. Nothing was deleted.', 'files.folder.error.changed', 409, 'conflict');

export function folderName(value: unknown): string {
  // slow-pattern: longer than any name is refused before it is read.
  const name = typeof value === 'string' && value.length <= 4 * MAX_FOLDER_NAME ? value.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  // A slash is how a path is written, and a dot names a place in one.
  if (name === '' || [...name].length > MAX_FOLDER_NAME || /[/\p{Cc}]/u.test(name) || name === '.' || name === '..') {
    throw new FolderError(
      `A folder needs a name of 1 to ${MAX_FOLDER_NAME} characters, without a slash.`, 'files.folder.error.name',
      422, 'validation_failed', { count: MAX_FOLDER_NAME },
    );
  }
  return name;
}

/** One name once in one place, whatever its case. The database holds to it. */
export const folderHandle = (parentId: string | null, name: string): string =>
  createHash('sha256').update(JSON.stringify([parentId, name.toLowerCase()])).digest('hex');

/** All folders of a store, with what is directly in each. */
export class FolderTree {
  private readonly byId: ReadonlyMap<string, Folder>;
  private readonly inside = new Map<string | null, Folder[]>();

  constructor(
    readonly all: readonly Folder[],
    /** Files directly in each folder. */
    private readonly files: ReadonlyMap<string, number>,
  ) {
    this.byId = new Map(all.map((folder) => [folder.id, folder]));
    for (const folder of all) this.inside.set(folder.parentId, [...(this.inside.get(folder.parentId) ?? []), folder]);
  }

  get(id: string): Folder {
    const folder = this.byId.get(id);
    if (!folder) throw folderMissing();
    return folder;
  }

  foldersIn(id: string | null): readonly Folder[] {
    return this.inside.get(id) ?? [];
  }

  filesIn(id: string): number {
    return this.files.get(id) ?? 0;
  }

  /** This folder and every one below it. */
  under(id: string): readonly Folder[] {
    const found = [this.get(id)];
    // Grows while it is read; a folder is met once, for it has one parent.
    for (let at = 0; at < found.length; at += 1) found.push(...this.foldersIn(found[at]!.id));
    return found;
  }

  /** From the top down to this folder. */
  path(id: string): readonly Folder[] {
    const path = [this.get(id)];
    for (let { parentId } = path[0]!; parentId !== null; { parentId } = path[0]!) path.unshift(this.get(parentId));
    return path;
  }

  /** Files and folders below this one. */
  contents(id: string): { readonly files: number; readonly folders: number } {
    const under = this.under(id);
    return { files: under.reduce((sum, folder) => sum + this.filesIn(folder.id), 0), folders: under.length - 1 };
  }

  /** Refuses more than a folder may hold. The top may hold anything. */
  assertRoom(to: string | null, arriving: { readonly direct: number; readonly all: number }): void {
    if (to === null) return;
    if (this.filesIn(to) + this.foldersIn(to).length + arriving.direct > MAX_IN_FOLDER) {
      throw new FolderError(`A folder holds ${MAX_IN_FOLDER} files and folders.`, 'files.folder.error.full', 422, 'validation_failed', { count: MAX_IN_FOLDER });
    }
    const top = this.contents(this.path(to)[0]!.id);
    if (top.files + top.folders + arriving.all > MAX_IN_TREE) {
      throw new FolderError(`A folder holds ${MAX_IN_TREE} files and folders, with everything below it.`, 'files.folder.error.fullTree', 422, 'validation_failed', { count: MAX_IN_TREE });
    }
  }
}
