'use server';

/**
 * Web · app/actions/file-folders.ts
 * Reading and changing the folders of the media library from an open screen.
 *
 * Every one names the store it is for, as those of the files do: with two stores
 * open in two tabs, one would otherwise change the folders of the other.
 * Layer: web/actions.
 */

import { ApiError, apiFetch } from '../../lib/api';
import type { FolderContents, FolderDto, FolderMove } from '../../lib/file-folders';
import type { MediaResult } from '../../lib/media';
import { currentSession } from '../../lib/stores';

async function ask<T>(handle: string, path: string, method = 'GET', body?: unknown): Promise<MediaResult<T>> {
  try {
    const session = await currentSession();
    if (!session) return { ok: false, error: 'Sign in again.', reason: 'files.upload.signedOut' };
    if (session.stores.find((store) => store.handle === handle)?.id !== session.storeId) {
      return { ok: false, error: 'Another store is open in this browser.', reason: 'files.upload.otherStore' };
    }
    return { ok: true, data: (await apiFetch<T>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) })).data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, reason: error.reason, params: error.params };
    return { ok: false, error: '', reason: 'files.upload.network' };
  }
}

const one = (id: string): string => `/files/folders/${encodeURIComponent(id)}`;

/** Every folder of the store, for the choice of where to move something. */
export async function listFolders(handle: string): Promise<MediaResult<readonly FolderDto[]>> {
  return ask(handle, '/files/folders');
}

export async function createFolder(handle: string, name: string, parentId: string | null): Promise<MediaResult<FolderDto>> {
  return ask(handle, '/files/folders', 'POST', { name, parentId });
}

export async function renameFolder(handle: string, id: string, name: string, version: number): Promise<MediaResult<FolderDto>> {
  return ask(handle, one(id), 'PATCH', { name, version });
}

export async function moveToFolder(handle: string, move: FolderMove): Promise<MediaResult<{ files: number; folders: number; to: string | null }>> {
  return ask(handle, '/files/move', 'POST', move);
}

/** Asked right before the question whether to delete is shown. */
export async function folderContents(handle: string, id: string): Promise<MediaResult<FolderContents>> {
  return ask(handle, `${one(id)}/contents`);
}

/** `seen` is what the person was told: with other numbers the API deletes nothing. */
export async function deleteFolder(handle: string, id: string, seen: { files: number; folders: number }): Promise<MediaResult<{ files: number; folders: number }>> {
  return ask(handle, `${one(id)}?files=${seen.files}&folders=${seen.folders}`, 'DELETE');
}
