/**
 * Web · app/store/[handle]/content/metaobjects/[id]/[[...rest]]/route.ts
 * The former addresses of a content type and of its entries, which had the id
 * of the type in them where its key is now.
 *
 * Only the API knows the key, so this cannot be done in middleware with the
 * other moves. What it does not find goes on with the id: the page there says
 * whether it is missing or was not answered.
 * Layer: web.
 */

import { settingsPaths, storePaths } from '@deservefirst/contracts';

import { signInUrl } from '../../../../../../../lib/auth-entry';
import { contentTypeAt } from '../../../../../../../lib/content-type-at';
import { readSession } from '../../../../../../../lib/stores';

const to = (path: string, status: 307 | 308) => new Response(null, { status, headers: { location: path } });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ handle: string; id: string; rest?: string[] }> },
) {
  const { handle, id, rest = [] } = await params;
  const { pathname, search } = new URL(request.url);
  // Entries are listed one type at a time; these are the types.
  if (id === 'entries') return to(`${storePaths.metaobjects(handle)}${search}`, 307);

  const read = await readSession();
  if (read.kind === 'signedOut') return to(signInUrl(`${pathname}${search}`), 307);
  if (read.kind === 'session') {
    const store = read.session.stores.find((entry) => entry.handle === handle);
    // The key is asked of the store the session is in.
    if (store?.id !== read.session.storeId) {
      return to(`/enter/${encodeURIComponent(handle)}?returnPath=${encodeURIComponent(`${pathname}${search}`)}`, 307);
    }
  }

  const type = await contentTypeAt(id).catch(() => null);
  const named = type ?? { id, type: id };
  const [part, ...further] = rest;
  const path =
    part === 'entries'
      ? [storePaths.metaobjectEntries(handle, named.type), ...further.map(encodeURIComponent)].join('/')
      : [settingsPaths.metaobjectDefinition(handle, named), ...rest.map(encodeURIComponent)].join('/');
  return to(`${path}${search}`, type ? 308 : 307);
}
