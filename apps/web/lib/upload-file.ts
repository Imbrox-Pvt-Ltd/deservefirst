/**
 * Web · lib/upload-file.ts
 * Sends one file to the library and says how far it has got.
 *
 * XMLHttpRequest rather than fetch because it is the only browser API that
 * reports upload progress. The body is the file itself, not base64 inside a
 * server action: those are held whole in memory and capped at one megabyte.
 * Layer: web/lib.
 */

import type { MediaResult } from './media';
import type { ApiResponse, FileDto } from './types';

export interface UploadRequest {
  readonly handle: string;
  readonly file: File;
  /** Puts these bytes in place of an existing file instead of adding one. */
  readonly replaces?: { readonly id: string; readonly version: number };
  /** 0 to 1. At 1 the bytes have left and the server is checking them. */
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
}

export function uploadFileBytes(upload: UploadRequest): Promise<MediaResult<FileDto>> {
  const search = new URLSearchParams({ name: upload.file.name });
  if (upload.replaces) {
    search.set('replaces', upload.replaces.id);
    search.set('version', String(upload.replaces.version));
  }

  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const cancelled = () => resolve({ ok: false, error: '', reason: 'files.upload.cancelled' });
    const broken = () => resolve({ ok: false, error: '', reason: 'files.upload.network' });

    request.open('POST', `/uploads/${encodeURIComponent(upload.handle)}?${search.toString()}`);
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
        const body = JSON.parse(request.responseText) as ApiResponse<FileDto>;
        const error = body.errors[0];
        if (error || !body.data) {
          resolve({ ok: false, error: error?.detail ?? '', reason: error?.reason, params: error?.params });
        } else {
          resolve({ ok: true, data: body.data });
        }
      } catch {
        broken();
      }
    };
    if (upload.signal?.aborted) return cancelled();
    upload.signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(upload.file);
  });
}
