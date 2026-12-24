'use server';

/**
 * Web · app/actions/saved-views.ts
 * Saving, renaming, changing, copying and deleting a view of a list.
 *
 * A new name or search leaves the address as it was, so the page is told to read
 * its views again.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import type { OwnListView } from '@deservefirst/contracts';

import { apiFetch } from '../../lib/api';
import { viewsPath } from '../../lib/view-lists';

interface Refused {
  readonly ok: false;
  readonly message: string;
}
export type ViewResult = { readonly ok: true; readonly view: OwnListView } | Refused;
export type ViewRemoved = { readonly ok: true } | Refused;

async function send<T>(list: string, method: string, below: string, body?: unknown): Promise<{ readonly ok: true; readonly data: T } | Refused> {
  const path = viewsPath(list);
  if (!path) return { ok: false, message: 'error.unknown' };
  try {
    const { data } = await apiFetch<T>(`${path}${below}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    revalidatePath('/store/[handle]', 'layout');
    return { ok: true, data };
  } catch (error) {
    // Refused or not answered: the API client has put both in the reader's words.
    return { ok: false, message: error instanceof Error ? error.message : 'error.unknown' };
  }
}

async function viewed(list: string, method: string, below: string, body: unknown): Promise<ViewResult> {
  const answer = await send<OwnListView>(list, method, below, body);
  return answer.ok ? { ok: true, view: answer.data } : answer;
}

const one = (id: string): string => `/${encodeURIComponent(id)}`;

export async function createView(list: string, name: string, query: string, order?: string | null): Promise<ViewResult> {
  return viewed(list, 'POST', '', { name, query, order });
}

export async function saveView(list: string, id: string, query: string, order?: string | null): Promise<ViewResult> {
  return viewed(list, 'PATCH', one(id), { query, order });
}

export async function renameView(list: string, id: string, name: string): Promise<ViewResult> {
  return viewed(list, 'PATCH', one(id), { name });
}

export async function duplicateView(list: string, id: string, name: string): Promise<ViewResult> {
  return viewed(list, 'POST', `${one(id)}/duplicate`, { name });
}

export async function deleteView(list: string, id: string): Promise<ViewRemoved> {
  const answer = await send(list, 'DELETE', one(id));
  return answer.ok ? { ok: true } : answer;
}
