/**
 * Web · app/store/[handle]/activity/export/route.ts
 * Passes the file of the activity log from the API to the browser as it arrives.
 *
 * The session cookie belongs to this origin and the API is a different one, so
 * the file comes through here. Only this admin may ask, and the store in the
 * address must be the one the session is in: the API answers for that one.
 * Layer: web.
 */

import { cookies } from 'next/headers';

import { isActivityKind } from '@deservefirst/contracts';

import { SESSION_COOKIE } from '../../../../../lib/auth-entry';
import { visitorHeaders } from '../../../../../lib/request-facts';
import { logAddress } from '../../../../../lib/settings-pages';
import { currentSession } from '../../../../../lib/stores';

const API = `${process.env.API_URL ?? 'http://127.0.0.1:4000'}/2026-01/platform/activity.csv`;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const { handle } = await params;
  // `none` is an address somebody typed.
  if (!['same-origin', 'none', null].includes(request.headers.get('sec-fetch-site'))) {
    return new Response(null, { status: 403 });
  }
  const kind = new URL(request.url).searchParams.get('kind');
  const only = isActivityKind(kind) ? kind : null;
  const back = logAddress(encodeURIComponent(handle), { only });
  // Relative, because behind a proxy this server does not know its own name.
  const failed = new Response(null, {
    status: 303,
    headers: { location: `${back}${back.includes('?') ? '&' : '?'}export=failed`, 'cache-control': 'no-store' },
  });

  const session = await currentSession().catch(() => null);
  const store = session?.stores.find((candidate) => candidate.handle === handle);
  if (!session || !store || store.id !== session.storeId) return failed;

  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  const language = session.locale?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  try {
    const answer = await fetch(`${API}?${new URLSearchParams({ language, ...(only ? { kind: only } : {}) })}`, {
      headers: { cookie: `df_session=${token}`, 'x-store-handle': handle, ...(await visitorHeaders()) },
      cache: 'no-store',
    });
    if (!answer.ok || !answer.body) return failed;
    return new Response(answer.body, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="activity-${encodeURIComponent(handle)}.csv"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return failed;
  }
}
