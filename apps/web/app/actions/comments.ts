'use server';

/**
 * Web · app/actions/comments.ts
 * Server actions for moderating blog comments.
 *
 * Failures are answered with a catalogue key, never the API's sentence: the
 * only refusals a moderator can meet are "somebody got there first" and "it
 * did not save", and both have to read correctly on a French seat.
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
    const stale = error instanceof ApiError && error.code === 'conflict';
    return { ok: false, error: stale ? 'comments.conflict' : 'comments.failed' };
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
  } catch {
    return { ok: false, error: 'comments.failed' };
  }
}
