'use server';

/**
 * Web · app/actions/redirect-editing.ts
 * Changing, removing in bulk, and exporting redirect rules.
 * Creating, deleting one and importing live beside this in `redirects.ts`.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { RedirectResult } from './redirects';

function failed(error: unknown): RedirectResult {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, reason: error.reason, params: error.params };
  }
  return { ok: false, reason: 'redirect.failed' };
}

export async function updateRedirect(
  handle: string,
  id: string,
  input: { from: string; to: string; seen: { from: string; to: string } },
): Promise<RedirectResult> {
  try {
    await apiFetch(`/storefront/url-redirects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    revalidatePath(`/store/${handle}/redirects`);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

export async function deleteRedirects(
  handle: string,
  ids: readonly string[],
): Promise<RedirectResult> {
  try {
    await apiFetch('/storefront/url-redirects/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
    revalidatePath(`/store/${handle}/redirects`);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

export async function exportRedirects(
  /** Only these rules. Without it, every rule. */
  ids?: readonly string[],
): Promise<RedirectResult & { csv?: string }> {
  try {
    const { data } = await apiFetch<{ csv: string }>(
      '/storefront/url-redirects/export',
      ids ? { method: 'POST', body: JSON.stringify({ ids }) } : undefined,
    );
    return { ok: true, csv: data.csv };
  } catch (error) {
    return failed(error);
  }
}
