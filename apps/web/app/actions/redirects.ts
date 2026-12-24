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

import type { RedirectImportReportDto } from '../../lib/types';

import { ApiError, apiFetch } from '../../lib/api';

export interface RedirectResult {
  readonly ok: boolean;
  readonly error?: string;
  /**
   * The refusal's catalogue key and values (§4.9.4 / §9.24, **B74-002**).
   *
   * Forwarded rather than flattened into `error`, which is what this action did
   * until Batch 75: the API's English `detail` was the only thing that reached
   * the screen, so a French merchant who typed a target on another host read an
   * English lecture inside a French banner. `error` stays as the fallback for a
   * refusal from somewhere else in the stack that has no key yet.
   */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

function failed(error: unknown): RedirectResult {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, reason: error.reason, params: error.params };
  }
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

/**
 * A whole redirect map, from a file (**B17-009**).
 *
 * The catalog import writes a 301 per product it creates. This is the rest of
 * a moved store's URLs — collection pages, blog posts, campaign links — which
 * no product row can carry, and which nobody is going to type one at a time.
 *
 * The report is a success even when rules were refused: a file of two thousand
 * with nine bad ones wrote one thousand nine hundred and ninety-one, and
 * calling that a failure would send the merchant looking for a problem with the
 * import rather than with nine rows.
 */
export async function importRedirects(
  handle: string,
  csv: string,
  /** Asks what the file would do, and changes nothing. */
  check = false,
): Promise<RedirectResult & { data?: RedirectImportReportDto }> {
  try {
    const response = await apiFetch<RedirectImportReportDto>('/storefront/url-redirects/import', {
      method: 'POST',
      body: JSON.stringify({ csv, check }),
    });
    if (!check) refresh(handle);
    return { ok: true, data: response.data };
  } catch (error) {
    return failed(error);
  }
}
