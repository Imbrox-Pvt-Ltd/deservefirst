'use server';

/**
 * Web · app/actions/messages.ts
 * Marking a contact message read or unread, and deleting it.
 *
 * A failure is a catalogue key, never the API's sentence, so it reads correctly
 * on a French seat.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, isNotFound } from '../../lib/api';

export type MessageResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

async function change(handle: string, id: string, init: RequestInit): Promise<MessageResult> {
  try {
    await apiFetch(`/storefront/contact-messages/${encodeURIComponent(id)}`, init);
  } catch (error) {
    return { ok: false, error: isNotFound(error) ? 'messages.gone' : 'messages.failed' };
  }
  // The layout too: the menu shows how many are unread.
  revalidatePath(`/store/${handle}`, 'layout');
  return { ok: true };
}

export async function markMessage(
  handle: string,
  id: string,
  status: 'new' | 'read',
): Promise<MessageResult> {
  return change(handle, id, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export async function deleteMessage(handle: string, id: string): Promise<MessageResult> {
  return change(handle, id, { method: 'DELETE' });
}
