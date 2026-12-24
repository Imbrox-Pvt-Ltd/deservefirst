'use server';

/**
 * Web · app/actions/media-library.ts
 * Reads and changes to the media library made from a screen that is already open.
 *
 * Every one names the store it is for and is refused when the session has moved
 * to another: with two stores open in two tabs, the picker in one would show,
 * and insert, the other's files. Bytes do not come through here — see
 * `app/uploads`.
 *
 * None of them revalidates a path, for the reason in `content-admin.ts`: the
 * picker is open inside a post. The library itself asks for what changed.
 * Layer: web.
 */

import { ApiError, apiFetch } from '../../lib/api';
import {
  apiSearchOf,
  usedInChoices,
  type FileDetailDto,
  type FileLimitsDto,
  type FilePageDto,
  type FileUsageDto,
  type LibraryView,
  type MediaResult,
} from '../../lib/media';
import { moduleAccess } from '../../lib/module-access';
import { currentSession, type SessionSummary } from '../../lib/stores';
import type { FileDto } from '../../lib/types';

async function inStore<T>(handle: string, work: (session: SessionSummary) => Promise<T>): Promise<MediaResult<T>> {
  try {
    const session = await currentSession();
    if (!session) return { ok: false, error: 'Sign in again.', reason: 'files.upload.signedOut' };
    if (session.stores.find((store) => store.handle === handle)?.id !== session.storeId) {
      return {
        ok: false,
        error: 'Another store is open in this browser.',
        reason: 'files.upload.otherStore',
      };
    }
    return { ok: true, data: await work(session) };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: '', reason: 'files.upload.network' };
  }
}

const send = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

/** One page of the library plus what this seat may do, for the picker. */
export async function browseFiles(
  handle: string,
  view: LibraryView,
  pageSize: number,
  only?: LibraryView['kind'],
): Promise<
  MediaResult<{
    page: FilePageDto;
    limits: FileLimitsDto;
    canUpload: boolean;
    usedIn: readonly LibraryView['usedIn'][];
  }>
> {
  return inStore(handle, async ({ permissions }) => {
    const [page, limits, access] = await Promise.all([
      apiFetch<FilePageDto>(`/files/library?${apiSearchOf(view, pageSize, only)}`),
      apiFetch<FileLimitsDto>('/files/limits'),
      moduleAccess(),
    ]);
    return {
      page: page.data,
      limits: limits.data,
      canUpload: permissions.includes('files.write'),
      usedIn: usedInChoices(access),
    };
  });
}

export async function fileDetail(handle: string, id: string): Promise<MediaResult<FileDetailDto>> {
  return inStore(
    handle,
    async () => (await apiFetch<FileDetailDto>(`/files/files/${encodeURIComponent(id)}`)).data,
  );
}

/** One file with what this person may change of it. No file when this library has none by that id. */
export async function fileToEdit(
  handle: string,
  id: string,
): Promise<MediaResult<{ file: FileDetailDto | null; limits: FileLimitsDto; canManage: boolean }>> {
  return inStore(handle, async () => {
    const [file, limits, session] = await Promise.all([
      apiFetch<FileDetailDto>(`/files/files/${encodeURIComponent(id)}`).then(
        ({ data }) => data,
        (error: unknown) => {
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        },
      ),
      apiFetch<FileLimitsDto>('/files/limits'),
      currentSession(),
    ]);
    return { file, limits: limits.data, canManage: (session?.permissions ?? []).includes('files.write') };
  });
}

export async function filesUsage(
  handle: string,
  ids: readonly string[],
): Promise<MediaResult<readonly { id: string; name: string; usedIn: readonly FileUsageDto[] }[]>> {
  return inStore(
    handle,
    async () =>
      (
        await apiFetch<readonly { id: string; name: string; usedIn: readonly FileUsageDto[] }[]>(
          '/files/usage',
          send('POST', { ids }),
        )
      ).data,
  );
}

export async function saveFileDetails(
  handle: string,
  id: string,
  changes: {
    readonly name?: string;
    readonly alt?: string;
    readonly focalPoint?: { readonly x: number; readonly y: number } | null;
    readonly version: number;
  },
): Promise<MediaResult<FileDto>> {
  return inStore(handle, async () => {
    const saved = await apiFetch<FileDto>(`/files/files/${encodeURIComponent(id)}`, send('PATCH', changes));
    return saved.data;
  });
}

export async function setFilesStatus(
  handle: string,
  ids: readonly string[],
  status: 'ready' | 'archived',
): Promise<MediaResult<{ failed: number }>> {
  return inStore(handle, async () => {
    const outcomes = await Promise.allSettled(
      ids.map((id) => apiFetch(`/files/files/${encodeURIComponent(id)}`, send('PATCH', { status }))),
    );
    return { failed: outcomes.filter((outcome) => outcome.status === 'rejected').length };
  });
}

export async function deleteFiles(
  handle: string,
  ids: readonly string[],
): Promise<MediaResult<{ deleted: readonly string[]; failed: readonly string[] }>> {
  return inStore(handle, async () => {
    const outcome = await apiFetch<{ deleted: readonly string[]; failed: readonly string[] }>(
      '/files/bulk-delete',
      send('POST', { ids }),
    );
    return outcome.data;
  });
}
