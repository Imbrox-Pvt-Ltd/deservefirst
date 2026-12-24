/**
 * Files · application/folder-service.ts
 * Making, naming, moving and deleting the library's folders.
 *
 * Deleting a folder deletes what is in it. That is a lot to lose by one click,
 * so whoever asks says how many files and folders they were told of, and with
 * any other number nothing happens: somebody put a file in meanwhile. A file
 * that readers see and this person may not change keeps the whole folder.
 * Layer: application.
 */

import { isDuplicateKey } from '../../../core/entity-toolkit/named-write';
import {
  FileRuleError,
  FolderError,
  MAX_FOLDERS,
  folderChanged,
  folderName,
  folderTaken,
  type Folder,
  type FolderTree,
  type StoredFile,
} from '../domain';
import type { SqlFolderRepository } from '../infrastructure/sql-folder.repository';
import { MAX_BULK, type FilePage, type FilePageQuery, type FileRight, type FileService, type FileView, type UploadCommand } from './file-service';
import type { FileUsage } from './ports';

export interface FolderQuery extends FilePageQuery {
  /** The only kind a picker takes. It limits the files and is no search, so the folders stay. */
  readonly only?: FilePageQuery['kind'];
}

export interface FolderView extends Folder {
  /** Directly in it. */
  readonly files: number;
  readonly folders: number;
}

export interface FolderPage extends FilePage {
  readonly folders: readonly FolderView[];
  /** From the top to the open folder, which is the last. */
  readonly path: readonly { readonly id: string; readonly name: string }[];
}

export interface FolderContents {
  readonly files: number;
  readonly folders: number;
  /** Files that something shows. The first of them, for the question. */
  readonly used: readonly { readonly id: string; readonly name: string; readonly usedIn: readonly FileUsage[]; readonly locked: boolean }[];
  readonly usedCount: number;
  readonly locked: boolean;
}

export interface FolderMove {
  readonly fileIds: readonly string[];
  readonly folderIds: readonly string[];
  readonly to: string | null;
  /** A folder to make at `to` first, and to move everything into. */
  readonly newFolder?: unknown;
}

/** Folders offered by a search. Past this a longer word is the better help. */
const FOUND = 100;

const viewIn = (tree: FolderTree) => (folder: Folder): FolderView => ({
  ...folder,
  files: tree.filesIn(folder.id),
  folders: tree.foldersIn(folder.id).length,
});

async function onlyOnce<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    throw isDuplicateKey(error) ? folderTaken(name) : error;
  }
}

export class FolderService {
  constructor(
    private readonly files: FileService,
    private readonly folders: SqlFolderRepository,
  ) {}

  /** Every folder, for the choice of where to move something. */
  async all(): Promise<readonly FolderView[]> {
    const tree = await this.folders.tree();
    return tree.all.map(viewIn(tree));
  }

  /**
   * One folder, or the top for null. With a word or a filter it is searched
   * together with everything below it.
   */
  async open(id: string | null, { only, ...query }: FolderQuery): Promise<FolderPage> {
    const tree = await this.folders.tree();
    const path = id === null ? [] : tree.path(id);
    const word = query.search?.trim().toLowerCase() ?? '';
    const filtered = [query.kind, query.alt, query.usedIn, query.minBytes, query.maxBytes].some((asked) => asked !== undefined);

    const below = id === null ? tree.all : tree.under(id).slice(1);
    const searched = word !== '' || filtered;
    const within = !searched ? [id] : id === null ? undefined : [id, ...below.map((folder) => folder.id)];
    const page = await this.files.page({ ...query, kind: only ?? query.kind, ...(within ? { folders: within } : {}) });
    const shown = !searched
      ? tree.foldersIn(id)
      : filtered
        ? []
        : below.filter((folder) => folder.name.toLowerCase().includes(word)).slice(0, FOUND);
    return { ...page, folders: shown.map(viewIn(tree)), path: path.map(({ id: at, name }) => ({ id: at, name })) };
  }

  async create(name: unknown, parentId: string | null): Promise<FolderView> {
    const folder = await this.make(folderName(name), parentId);
    return { ...folder, files: 0, folders: 0 };
  }

  private make(name: string, parentId: string | null): Promise<Folder> {
    return onlyOnce(name, () => this.folders.changing((tree) => this.makeIn(tree, name, parentId)));
  }

  private async makeIn(tree: FolderTree, name: string, parentId: string | null): Promise<Folder> {
    if (parentId !== null) tree.get(parentId);
    if (tree.all.length >= MAX_FOLDERS) {
      throw new FolderError(`A store keeps ${MAX_FOLDERS} folders.`, 'files.folder.error.tooMany', 422, 'validation_failed', { count: MAX_FOLDERS });
    }
    tree.assertRoom(parentId, { direct: 1, all: 1 });
    return this.folders.insert(name, parentId);
  }

  async rename(id: string, wanted: unknown, expectedVersion?: number): Promise<FolderView> {
    const name = folderName(wanted);
    return onlyOnce(name, () => this.folders.changing(async (tree) => {
      const folder = tree.get(id);
      if (expectedVersion !== undefined && expectedVersion !== folder.version) {
        throw new FolderError('Someone else changed this folder. Reload, then try again.', 'files.folder.error.conflict', 409, 'conflict');
      }
      return { ...viewIn(tree)(folder), ...(await this.folders.change(folder, { name })) };
    }));
  }

  /** All of them or none. */
  async move({ fileIds, folderIds, to, newFolder }: FolderMove): Promise<{ readonly files: number; readonly folders: number; readonly to: string | null }> {
    const files = [...new Set(fileIds)];
    const wanted = [...new Set(folderIds)];
    const moving = files.length + wanted.length;
    if (moving === 0 || moving > MAX_BULK) {
      throw new FileRuleError(`Choose between 1 and ${MAX_BULK} files or folders.`, 'files.error.bulk', { count: MAX_BULK });
    }
    const name = newFolder === undefined ? null : folderName(newFolder);

    /** The name that is being given, for the refusal of one that is taken. */
    let naming = name ?? '';
    try {
      return await this.folders.changing(async (tree) => {
        const folders = wanted.map((id) => tree.get(id));
        if (to !== null) {
          tree.get(to);
          const above = new Set(tree.path(to).map((folder) => folder.id));
          if (folders.some((folder) => above.has(folder.id))) {
            throw new FolderError('A folder cannot be moved into itself.', 'files.folder.error.inside');
          }
        }
        const present = await this.files.withIds(files);
        if (present.length < files.length) {
          throw Object.assign(new FileRuleError('That file does not exist.', 'files.error.missing'), { status: 404, code: 'not_found' });
        }

        // What is there already is not counted a second time.
        const staying = name === null ? to : undefined;
        const newFiles = present.filter((file) => file.folderId !== staying);
        const newFolders = folders.filter((folder) => folder.parentId !== staying);
        const moved = newFolders.reduce((sum, folder) => {
          const { files: held, folders: below } = tree.contents(folder.id);
          return sum + held + below + 1;
        }, newFiles.length);
        if (name === null) {
          const top = to === null ? null : tree.path(to)[0]!.id;
          // From elsewhere in the same tree: it holds no more than before.
          const already = [...newFiles.map((file) => ({ at: file.folderId, size: 1 })), ...newFolders.map((folder) => {
            const held = tree.contents(folder.id);
            return { at: folder.parentId, size: held.files + held.folders + 1 };
          })].reduce((sum, { at, size }) => sum + (at !== null && tree.path(at)[0]!.id === top ? size : 0), 0);
          tree.assertRoom(to, { direct: newFiles.length + newFolders.length, all: moved - already });
        }

        naming = name ?? '';
        const target = name === null ? to : (await this.makeIn(tree, name, to)).id;
        if (name !== null && to !== null) tree.assertRoom(to, { direct: 1, all: 1 + moved });
        await this.folders.moveFiles(newFiles.map((file) => file.id), target);
        for (const folder of newFolders) {
          naming = folder.name;
          await this.folders.change(folder, { parentId: target });
        }
        return { files: files.length, folders: wanted.length, to: target };
      });
    } catch (error) {
      throw isDuplicateKey(error) ? folderTaken(naming) : error;
    }
  }

  /** An upload into an open folder. The bytes are stored before the row is. */
  async upload(command: UploadCommand, id: string): Promise<FileView> {
    // Before the bytes go anywhere, and again when the row is written.
    (await this.folders.tree()).assertRoom(id, { direct: 1, all: 1 });
    return this.files.upload({ ...command, folderId: id }, (insert) =>
      this.folders.receiving(id, async (tree) => {
        tree.assertRoom(id, { direct: 1, all: 1 });
        return insert();
      }));
  }

  /** What would go with it. */
  async contents(id: string, right: FileRight): Promise<FolderContents> {
    const tree = await this.folders.tree();
    const { folders } = tree.contents(id);
    const files = await this.files.inFolders(tree.under(id).map((folder) => folder.id));
    const used = (await this.files.usageOfAll(files, right)).filter((file) => file.usedIn.length > 0);
    return {
      files: files.length,
      folders,
      used: used.slice(0, MAX_BULK),
      usedCount: used.length,
      locked: used.some((file) => file.locked),
    };
  }

  async remove(id: string, seen: { readonly files: number; readonly folders: number }, right: FileRight): Promise<{ readonly files: number; readonly folders: number }> {
    const idsUnder = (tree: FolderTree) => tree.under(id).map((folder) => folder.id);
    const looked = await this.files.inFolders(idsUnder(await this.folders.tree()));
    // Reads every post and page, so it is not done while the folders are held.
    await this.files.assertMayChangeAll(looked, right);
    const known = new Set(looked.map((file) => file.id));

    const gone = await this.folders.changing(async (tree): Promise<{ files: readonly StoredFile[]; folders: number }> => {
      const under = idsUnder(tree);
      const files = await this.files.inFolders(under);
      const folders = under.length - 1;
      if (files.length !== seen.files || folders !== seen.folders || files.some((file) => !known.has(file.id))) throw folderChanged();
      await this.folders.remove(under);
      await this.files.markDeleted(files);
      return { files, folders };
    });
    await this.files.afterDeleting(gone.files);
    return { files: gone.files.length, folders: gone.folders };
  }
}
