'use server';

/**
 * Web · app/actions/redirects.ts
 * Deciding where an old link leads.
 *
 * Reading the list is not here — the screen fetches it server-side from the
 * resource surface, like every other list in this app. These are the two writes
 * the storefront module owns, and each can fail for a reason the merchant
 * caused and can fix: a rule that loops, one that points off-site, or a source
 * they have already redirected somewhere else. Those are messages to read, not
 * errors to crash a screen on.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch } from '../../lib/api';

export interface RedirectResult {
  readonly ok: boolean;
  readonly error?: string;
}

function failed(error: unknown): RedirectResult {
  return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
}

const refresh = (handle: string) => revalidatePath(`/store/${handle}/redirects`);

export async function createRedirect(
  handle: string,
  input: { from: string; to: string },
): Promise<RedirectResult> {
  try {
    await apiFetch('/storefront/url-redirects', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    refresh(handle);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

export async function deleteRedirect(handle: string, id: string): Promise<RedirectResult> {
  try {
    await apiFetch(`/storefront/url-redirects/${id}`, { method: 'DELETE' });
    refresh(handle);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}
