/**
 * Web · app/store/[handle]/save/route.ts
 * Saves what may be too long for a server action.
 *
 * The framework has one size limit for every action, and one megabyte is less
 * than a long post in Japanese needs once it is encoded. Raising it would raise
 * it for every form there is. So these few come here instead: the same
 * functions, behind the same middleware, with a limit of their own.
 * Layer: web.
 */

import { RICH_TEXT_REQUEST_BYTES } from '@deservefirst/contracts';
import { cookies } from 'next/headers';

import { createEntry, saveEntry } from '../../../actions/content';
import { savePageRecord, savePost, saveTranslations } from '../../../actions/content-admin';
import { savePolicy, savePolicyTranslations } from '../../../actions/policies';
import { SESSION_COOKIE } from '../../../../lib/auth-entry';
import { once } from '../../../../lib/once';

const saves = () => ({
  post: savePost,
  page: savePageRecord,
  policy: savePolicy,
  policyTranslations: savePolicyTranslations,
  createEntry,
  entry: saveEntry,
  translations: (_handle: string, ...rest: Parameters<typeof saveTranslations>) => saveTranslations(...rest),
});
export type LongSaves = ReturnType<typeof saves>;

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** Stopped at the limit, whatever length was declared. */
async function textOf(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let next = await reader?.read(); next && !next.done; next = await reader?.read()) {
    size += next.value.byteLength;
    if (size > RICH_TEXT_REQUEST_BYTES) {
      await reader?.cancel();
      return null;
    }
    chunks.push(next.value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const text = await textOf(request);
  if (text === null) return answer({ ok: false, reason: 'error.requestTooLarge' }, 413);
  let asked: { save?: unknown; args?: unknown };
  try {
    asked = JSON.parse(text) ?? {};
  } catch {
    return answer({ ok: false }, 400);
  }
  const { save, args } = asked;
  const known = saves();
  if (typeof save !== 'string' || !Object.hasOwn(known, save) || !Array.isArray(args)) {
    return answer({ ok: false }, 400);
  }
  const run = known[save as keyof LongSaves] as (...all: unknown[]) => Promise<unknown>;
  const person = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  const { handle } = await params;
  return answer(await once(person, request.headers.get('x-df-save-id'), () => run(handle, ...args)));
}
