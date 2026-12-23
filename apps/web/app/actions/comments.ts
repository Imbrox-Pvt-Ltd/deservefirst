'use server';

/**
 * Web · app/actions/comments.ts
 * Server actions for moderating blog comments.
 *
 * Failures are answered with a catalogue key, never the API's own sentence,
 * because they have to read correctly on a French seat. The one exception is
 * "another store is open", which `lib/api.ts` has already put in their language.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { CommentAction, CommentStatus } from '../../lib/comments';

export type CommentActionResult =
  | { readonly ok: true; readonly status: CommentStatus; readonly version: number }
  | { readonly ok: false; readonly error: string };

export type BulkCommentResult =
  | { readonly ok: true; readonly failed: number }
  | { readonly ok: false; readonly error: string };

/** Deleting answers without a version: there is nothing left to change. */
interface Decided {
  readonly status: CommentStatus;
  readonly version?: number;
}

const refresh = (handle: string) => revalidatePath(`/store/${handle}/content/comments`, 'layout');

function failure(error: unknown): string {
  if (error instanceof ApiError && error.reason === 'error.otherStore') return error.message;
  return error instanceof ApiError && error.code === 'conflict' ? 'comments.conflict' : 'comments.failed';
}

export async function moderateComment(
  handle: string,
  id: string,
  action: CommentAction,
  version: number,
): Promise<CommentActionResult> {
  const path = `/content/comments/${encodeURIComponent(id)}`;
  try {
    const { data } =
      action === 'delete'
        ? await apiFetch<Decided>(`${path}?version=${version}`, { method: 'DELETE' })
        : await apiFetch<Decided>(`${path}/${action}`, {
            method: 'POST',
            body: JSON.stringify({ version }),
          });
    refresh(handle);
    return { ok: true, status: data.status, version: data.version ?? version };
  } catch (error) {
    return { ok: false, error: failure(error) };
  }
}

export async function moderateComments(
  handle: string,
  ids: readonly string[],
  action: CommentAction,
): Promise<BulkCommentResult> {
  try {
    const { data } = await apiFetch<{ failed: readonly string[] }>('/content/comments/bulk', {
      method: 'POST',
      body: JSON.stringify({ action, ids }),
    });
    refresh(handle);
    return { ok: true, failed: data.failed.length };
  } catch (error) {
    return { ok: false, error: failure(error) };
  }
}
