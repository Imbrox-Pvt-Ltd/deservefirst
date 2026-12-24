/**
 * Web · lib/upload-file.ts
 * Sends one file, to the library or as a theme, and says how far it has got.
 *
 * XMLHttpRequest rather than fetch because it is the only browser API that
 * reports upload progress. The body is the file itself, not base64 inside a
 * server action: those are held whole in memory and capped at one megabyte.
 *
 * A server that is busy, or has had enough from this person for now, says when
 * to come back. That is waited for here, so nobody has to press anything.
 * Layer: web/lib.
 */

import type { MediaResult } from './media';
import type { ThemeResult } from '../app/actions/theme-library';
import type { ThemeRefusal } from './theme-messages';
import type { ApiResponse, FileDto } from './types';

export interface UploadRequest {
  readonly handle: string;
  readonly file: File;
  /** Puts these bytes in place of an existing file instead of adding one. */
  readonly replaces?: { readonly id: string; readonly version: number };
  /** 0 to 1. At 1 the bytes have left and the server is checking them. */
  readonly onProgress?: (fraction: number) => void;
  /** True while the server has asked for a pause, false when it is over. */
  readonly onHeld?: (held: boolean) => void;
  readonly signal?: AbortSignal;
}

/** Refusals that only mean "not now". */
const NOT_NOW = new Set(['error.rateLimited', 'error.busy']);
/** Long enough for everything else in a full batch to go first. */
const KEEP_TRYING_MS = 15 * 60 * 1000;
const LONGEST_PAUSE_S = 30;

export function uploadFileBytes(upload: UploadRequest): Promise<MediaResult<FileDto>> {
  const search = new URLSearchParams({ name: upload.file.name });
  if (upload.replaces) {
    search.set('replaces', upload.replaces.id);
    search.set('version', String(upload.replaces.version));
  }

  return send<FileDto>(`/uploads/${encodeURIComponent(upload.handle)}?${search.toString()}`, upload).then((answer) => {
    if ('failed' in answer) return { ok: false, error: '', reason: answer.failed };
    const error = answer.errors[0];
    return error || !answer.data
      ? { ok: false, error: error?.detail ?? '', reason: error?.reason, params: error?.params }
      : { ok: true, data: answer.data };
  });
}

/** What the check noted in a theme it took. With a key it says which part shows nothing. */
export interface ThemeWarning {
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly key?: string;
  readonly params?: Readonly<Record<string, string>>;
}

/** Adds a theme archive to the drafts. The first error sums up; the rest are each problem found. */
export async function uploadThemeArchive(
  upload: Pick<UploadRequest, 'handle' | 'file' | 'onProgress' | 'onHeld' | 'signal'>,
): Promise<ThemeResult<{ name: string; fileCount: number; warnings: readonly ThemeWarning[] }> & ThemeRefusal> {
  const answer = await send<{ name: string; fileCount: number; warnings: readonly ThemeWarning[] }>(
    `/uploads/${encodeURIComponent(upload.handle)}/theme`,
    upload,
  );
  if ('failed' in answer) return { ok: false, code: 'unreachable' };
  const [error, ...problems] = answer.errors;
  if (!error && answer.data) return { ok: true, data: answer.data };
  return { ok: false, code: error?.code, error: error?.detail, reason: error?.reason, params: error?.params, problems };
}

type Answer<T> = ApiResponse<T> | { readonly failed: string };
type Sending = Pick<UploadRequest, 'file' | 'onProgress' | 'onHeld' | 'signal'>;

/** The bytes to one of our own upload routes, again for as long as the answer is "not now". */
async function send<T>(address: string, upload: Sending): Promise<Answer<T>> {
  const until = Date.now() + KEEP_TRYING_MS;
  for (;;) {
    const answer = await sendOnce<T>(address, upload);
    const refusal = 'failed' in answer ? undefined : answer.errors[0];
    if (!refusal?.reason || !NOT_NOW.has(refusal.reason) || Date.now() > until) return answer;
    upload.onHeld?.(true);
    // A little apart, so that several held together do not come back together.
    const seconds = Math.min(LONGEST_PAUSE_S, Math.max(1, Number(refusal.params?.seconds) || 1)) + Math.random();
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    if (upload.signal?.aborted) return { failed: 'files.upload.cancelled' };
    upload.onProgress?.(0);
    upload.onHeld?.(false);
  }
}

function sendOnce<T>(address: string, upload: Sending): Promise<Answer<T>> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const cancelled = () => resolve({ failed: 'files.upload.cancelled' });
    const broken = () => resolve({ failed: 'files.upload.network' });

    request.open('POST', address);
    request.setRequestHeader('content-type', 'application/octet-stream');
    // A header another site cannot send without asking first; see the route.
    request.setRequestHeader('x-df-upload', '1');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) upload.onProgress?.(event.loaded / event.total);
    };
    request.onerror = broken;
    request.onabort = cancelled;
    request.onload = () => {
      try {
        const body = JSON.parse(request.responseText) as ApiResponse<T>;
        if (Array.isArray(body.errors)) resolve(body);
        else broken();
      } catch {
        broken();
      }
    };
    if (upload.signal?.aborted) return cancelled();
    upload.signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(upload.file);
  });
}
