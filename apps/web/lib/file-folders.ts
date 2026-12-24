/**
 * Web · lib/file-folders.ts
 * Folders of the media library, as the API answers them.
 *
 * No directive, so the page (server) and the screens (client) share one copy.
 * Layer: web/lib.
 */

import type { FileUsageDto } from './media';

export interface FolderDto {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  /** Directly in it. */
  readonly files: number;
  readonly folders: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

/** What deleting a folder would delete, with everything below it. */
export interface FolderContents {
  readonly files: number;
  readonly folders: number;
  /** The first of the files that something shows. */
  readonly used: readonly { readonly id: string; readonly name: string; readonly usedIn: readonly FileUsageDto[]; readonly locked: boolean }[];
  readonly usedCount: number;
  /** Readers see one of them, and this person may not publish: it cannot be deleted. */
  readonly locked: boolean;
}

export interface FolderMove {
  readonly fileIds: readonly string[];
  readonly folderIds: readonly string[];
  /** Null is the top. */
  readonly to: string | null;
  /** Made at `to`, and everything goes into it: "Move and create". */
  readonly newFolder?: string;
}
