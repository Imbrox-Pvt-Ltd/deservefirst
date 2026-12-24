'use server';

/**
 * Web · app/actions/bulk-edit.ts
 * One change to many entries, posts or pages, answered for each of them.
 * Layer: web/actions.
 */

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

export interface BulkEditRequest {
  readonly kind: 'entry' | 'article' | 'page';
  readonly action: 'set' | 'publish' | 'hide' | 'delete';
  /** At the version the list showed, so nobody's newer change is written over. */
  readonly items: readonly { readonly id: string; readonly version: number }[];
  readonly field?: string;
  readonly value?: unknown;
}

export interface BulkEditOutcome {
  readonly succeeded: readonly string[];
  readonly failed: readonly {
    readonly id: string;
    readonly reason: string | null;
    readonly message: string;
    readonly params?: Readonly<Record<string, string | number>>;
  }[];
}

export async function bulkEdit(edit: BulkEditRequest): Promise<ContentResult<BulkEditOutcome>> {
  try {
    const { data } = await apiFetch<BulkEditOutcome>('/content/bulk-edits', { method: 'POST', body: JSON.stringify(edit) });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}
