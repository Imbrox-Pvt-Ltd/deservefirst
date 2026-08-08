'use server';

/**
 * Web · app/actions/files.ts
 * Server actions for the media library.
 *
 * The bytes travel base64 inside JSON, which is what the API accepts and what
 * the platform already does for a theme archive. The browser reads the file and
 * hands the encoded string here; nothing about the storage backend, the bucket
 * or the public origin is knowable from the client (R2).
 *
 * Every action revalidates the library path rather than trusting the caller to
 * refetch — an upload that does not appear until a manual reload is the kind of
 * thing a merchant reports as "it did not save".
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { FileDto } from '../../lib/types';

export interface FileActionResult {
  readonly ok: boolean;
  readonly data?: FileDto;
  readonly error?: string;
}

const LIBRARY = '/content/files';

function refusal(error: unknown): FileActionResult {
  if (error instanceof ApiError) return { ok: false, error: error.message };
  return { ok: false, error: 'Something went wrong. Try again.' };
}

export async function uploadFile(
  handle: string,
  input: { name: string; mimeType: string; contentBase64: string; alt?: string },
): Promise<FileActionResult> {
  try {
    const response = await apiFetch<FileDto>('/files/files', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath(`/store/${handle}${LIBRARY}`);
    return { ok: true, data: response.data };
  } catch (error) {
    return refusal(error);
  }
}

export async function setFileAlt(
  handle: string,
  id: string,
  alt: string,
): Promise<FileActionResult> {
  try {
    const response = await apiFetch<FileDto>(`/files/files/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ alt }),
    });
    revalidatePath(`/store/${handle}${LIBRARY}`);
    return { ok: true, data: response.data };
  } catch (error) {
    return refusal(error);
  }
}

/**
 * Archive and restore. Deliberately not called `delete` anywhere in the chain:
 * they are different promises and the naming is what stops them being swapped
 * by somebody reading quickly (§4.7).
 */
export async function setFileStatus(
  handle: string,
  id: string,
  status: 'ready' | 'archived',
): Promise<FileActionResult> {
  try {
    const response = await apiFetch<FileDto>(`/files/files/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    revalidatePath(`/store/${handle}${LIBRARY}`);
    return { ok: true, data: response.data };
  } catch (error) {
    return refusal(error);
  }
}

export async function deleteFile(handle: string, id: string): Promise<FileActionResult> {
  try {
    await apiFetch(`/files/files/${id}`, { method: 'DELETE' });
    revalidatePath(`/store/${handle}${LIBRARY}`);
    return { ok: true };
  } catch (error) {
    return refusal(error);
  }
}
