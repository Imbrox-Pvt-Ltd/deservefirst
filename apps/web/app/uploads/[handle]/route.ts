/**
 * Web · app/uploads/[handle]/route.ts
 * Passes an upload from the browser to the API without holding it.
 *
 * The session cookie belongs to this origin and the API is a different one, so
 * the bytes come through here. They are streamed: the API applies the size limit
 * as they arrive. `middleware.ts` leaves this path out, because the framework
 * keeps only the first ten megabytes of a body that middleware has looked at.
 *
 * Being outside middleware, it makes its own two checks:
 * - a header that another site's page cannot send without a preflight, which
 *   nothing here answers, so a form elsewhere cannot upload as this person;
 * - the store in the address is the one the session is in. With two stores open
 *   in two tabs, the file would otherwise land in whichever was opened last.
 * Layer: web.
 */

import { cookies } from 'next/headers';

import { SESSION_COOKIE } from '../../../lib/auth-entry';
import { visitorHeaders } from '../../../lib/request-facts';
import { currentSession } from '../../../lib/stores';

const API = `${process.env.API_URL ?? 'http://127.0.0.1:4000'}/2026-01/files`;

function refuse(status: number, code: string, detail: string, reason?: string): Response {
  return Response.json({ data: null, meta: {}, errors: [{ code, detail, reason }] }, { status });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  if (request.headers.get('x-df-upload') !== '1') {
    return refuse(403, 'forbidden', 'Uploads are sent from the admin.');
  }

  const { handle } = await params;
  const session = await currentSession();
  if (!session) return refuse(401, 'unauthenticated', 'Sign in again.', 'files.upload.signedOut');
  const store = session.stores.find((candidate) => candidate.handle === handle);
  if (!store || store.id !== session.storeId) {
    return refuse(409, 'conflict', 'Another store is open in this browser.', 'files.upload.otherStore');
  }

  const asked = new URL(request.url).searchParams;
  const replaces = asked.get('replaces');
  const target = replaces
    ? `${API}/files/${encodeURIComponent(replaces)}/content?version=${encodeURIComponent(asked.get('version') ?? '')}`
    : `${API}/uploads?name=${encodeURIComponent(asked.get('name') ?? '')}`;
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? '';

  try {
    const answer = await fetch(target, {
      method: replaces ? 'PUT' : 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        cookie: `df_session=${token}`,
        'x-store-handle': handle,
        ...(await visitorHeaders()),
      },
      body: request.body,
      // Required by the runtime for a streamed body, and missing from its types.
      duplex: 'half',
      cache: 'no-store',
    } as RequestInit);
    return new Response(await answer.text(), {
      status: answer.status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch {
    return refuse(502, 'internal_error', 'The upload did not reach the server.', 'files.upload.network');
  }
}
