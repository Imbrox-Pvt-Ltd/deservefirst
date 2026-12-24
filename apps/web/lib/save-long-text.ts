/**
 * Web · lib/save-long-text.ts
 * How a form that holds a whole document saves it.
 *
 * Measured here first, with the table the API uses: somebody is told it is too
 * long in the moment they press Save, and by the same number. Nothing is sent,
 * and what they wrote stays where it is.
 * Layer: web/lib.
 */

import { tooLongIn, tooLongReason } from '@deservefirst/contracts';

import type { LongSaves } from '../app/store/[handle]/save/route';

/** These hand over the fields alone. The API gets them as `values`, and measures them by that name. */
const FIELDS_ALONE: ReadonlySet<keyof LongSaves> = new Set(['createEntry', 'translations', 'policyTranslations']);

type Rest<T> = T extends (handle: string, ...rest: infer R) => unknown ? R : never;

export async function saveLongText<K extends keyof LongSaves>(
  handle: string,
  save: K,
  ...args: Rest<LongSaves[K]>
): Promise<Awaited<ReturnType<LongSaves[K]>>> {
  type Result = Awaited<ReturnType<LongSaves[K]>>;
  for (const arg of args) {
    const found = tooLongIn(FIELDS_ALONE.has(save) ? { values: arg } : arg);
    if (found === null || found === 'too-deep') continue;
    return { ok: false, field: found.field, ...tooLongReason(found) } as unknown as Result;
  }
  const response = await fetch(`/store/${encodeURIComponent(handle)}/save`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      // The same on a copy the browser sends by itself; see lib/once.ts.
      'x-df-save-id': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    },
    body: JSON.stringify({ save, args }),
  });
  // Something in between gave up waiting. The save may still have happened.
  if (response.status >= 500) throw new TypeError(`No answer: ${response.status}`);
  // The sign-in page, when the session has ended: not JSON, and it throws.
  return (await response.json()) as Result;
}
