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
 *
 * After a cut connection our own server is asked how the upload ended. One that
 * never all arrived is sent again. One that may have been stored never is, since
 * that could store it twice: the person is told to look.
 * Layer: web/lib.
 */

import type { MediaResult } from './media';
import type { ThemeResult } from '../app/actions/theme-library';
import type { ThemeRefusal } from './theme-messages';
import type { ApiResponse, FileDto } from './types';
import type { UploadOutcome } from './upload-outcomes';

export interface UploadRequest {
  readonly handle: string;
  readonly file: File;
  /** Puts these bytes in place of an existing file instead of adding one. */
  readonly replaces?: { readonly id: string; readonly version: number };
  /** The folder a new file goes into. */
  readonly folder?: string;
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
/** After 2, 4, 8, 16 and 30 seconds it is not a moment's trouble. */
const MOST_CUTS = 5;
const ASK_EVERY_MS = 2_000;
/** Longer than our own server waits for the API to finish with a file. */
const ASK_MS = 12 * 60 * 1000;

export function uploadFileBytes(upload: UploadRequest): Promise<MediaResult<FileDto>> {
  const search = new URLSearchParams({ name: upload.file.name });
  if (upload.folder) search.set('folder', upload.folder);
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
  if ('failed' in answer) {
    return { ok: false, code: 'unreachable', reason: answer.failed === LOST ? 'themes.upload.notKnown' : undefined };
  }
  const [error, ...problems] = answer.errors;
  if (!error && answer.data) return { ok: true, data: answer.data };
  return { ok: false, code: error?.code, error: error?.detail, reason: error?.reason, params: error?.params, problems };
}

/** It may have been stored: nobody can say. */
const LOST = 'files.upload.notKnown';
/** It certainly was not. */
const CUT = 'files.upload.network';

type Answer<T> = ApiResponse<T> | { readonly failed: string };
type Sending = Pick<UploadRequest, 'file' | 'onProgress' | 'onHeld' | 'signal'>;

/** How long to wait before sending it again, or null when it must not be. */
function pauseFor(answer: Answer<unknown>, cuts: number): number | null {
  if ('failed' in answer) return answer.failed === CUT && cuts < MOST_CUTS ? 2 ** (cuts + 1) : null;
  const refusal = answer.errors[0];
  return refusal?.reason && NOT_NOW.has(refusal.reason) ? Math.max(1, Number(refusal.params?.seconds) || 1) : null;
}

/** The bytes to one of our own upload routes, again for as long as the answer is "not now". */
async function send<T>(address: string, upload: Sending): Promise<Answer<T>> {
  const until = Date.now() + KEEP_TRYING_MS;
  for (let cuts = 0; ; ) {
    const answer = await sendOnce<T>(address, upload);
    const pause = pauseFor(answer, cuts);
    if (pause === null || Date.now() > until) return answer;
    if ('failed' in answer) cuts += 1;
    upload.onHeld?.(true);
    // A little apart, so that several held together do not come back together.
    const seconds = Math.min(LONGEST_PAUSE_S, pause) + Math.random();
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    if (upload.signal?.aborted) return { failed: 'files.upload.cancelled' };
    upload.onProgress?.(0);
    upload.onHeld?.(false);
  }
}

/** What became of an upload whose connection was cut. A question, so it may be asked again. */
async function howItEnded<T>(address: string, id: string, upload: Sending): Promise<Answer<T>> {
  const until = Date.now() + ASK_MS;
  // `/uploads/<store>`, whichever of the two upload addresses it was sent to.
  const about = address.split('?')[0]!.split('/').slice(0, 3).join('/');
  while (Date.now() < until && !upload.signal?.aborted) {
    upload.onHeld?.(true);
    await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS));
    try {
      const response = await fetch(`${about}?sent=${id}`, {
        cache: 'no-store',
        ...(upload.signal ? { signal: upload.signal } : {}),
      });
      if (response.status === 401) return read<T>(await response.text());
      const outcome = (await response.json()) as UploadOutcome;
      if (outcome.state === 'answered') return read<T>(outcome.answer);
      if (outcome.state === 'notStored') return { failed: CUT };
      if (outcome.state === 'notKnown') return { failed: LOST };
      // Still under way: the file had all arrived and is being checked.
    } catch {
      // Not back yet.
    }
  }
  return { failed: upload.signal?.aborted ? 'files.upload.cancelled' : LOST };
}

/** The admin's own server says so when it lost the API, and knows how far the file had got. */
function read<T>(text: string): Answer<T> {
  try {
    const body = JSON.parse(text) as ApiResponse<T>;
    const reason = body.errors[0]?.reason;
    return reason === CUT || reason === LOST ? { failed: reason } : body;
  } catch {
    return { failed: LOST };
  }
}

function sendOnce<T>(address: string, upload: Sending): Promise<Answer<T>> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    const cancelled = () => resolve({ failed: 'files.upload.cancelled' });
    const cut = () => void howItEnded<T>(address, id, upload).then(resolve);

    request.open('POST', address);
    request.setRequestHeader('content-type', 'application/octet-stream');
    // A header another site cannot send without asking first; see the route.
    request.setRequestHeader('x-df-upload', '1');
    request.setRequestHeader('x-df-upload-id', id);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) upload.onProgress?.(event.loaded / event.total);
    };
    request.onerror = cut;
    request.onabort = cancelled;
    request.onload = () => resolve(read<T>(request.responseText));
    if (upload.signal?.aborted) return cancelled();
    upload.signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(upload.file);
  });
}
