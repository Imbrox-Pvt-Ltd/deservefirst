/**
 * Web · lib/pass-upload.ts
 * Passes an upload from the browser to the API without holding it.
 *
 * The session cookie belongs to this origin and the API is a different one, so
 * the bytes come through here. They are streamed: the API applies the size limit
 * as they arrive. `middleware.ts` leaves `uploads/` out, because the framework
 * keeps only the first ten megabytes of a body that middleware has looked at.
 *
 * Being outside middleware, it makes its own two checks:
 * - a header that another site's page cannot send without a preflight, which
 *   nothing here answers, so a form elsewhere cannot upload as this person;
 * - the store in the address is the one the session is in. With two stores open
 *   in two tabs, the file would otherwise land in whichever was opened last.
 * Layer: web/lib (server only).
 */

import { cookies } from 'next/headers';

import { SESSION_COOKIE } from './auth-entry';
import { visitorHeaders } from './request-facts';
import { sendUpload, whenNotKnownWho } from './send-upload';
import { readSession } from './stores';

const API = `${process.env.API_URL ?? 'http://127.0.0.1:4000'}/2026-01`;

function refuse(status: number, code: string, detail: string, reason?: string): Response {
  return Response.json({ data: null, meta: {}, errors: [{ code, detail, reason }] }, { status });
}

/** `path` is the API's, after the version. */
export async function passUpload(
  request: Request,
  handle: string,
  method: 'POST' | 'PUT',
  path: string,
): Promise<Response> {
  if (request.headers.get('x-df-upload') !== '1') {
    return refuse(403, 'forbidden', 'Uploads are sent from the admin.');
  }

  const read = await readSession();
  if (read.kind === 'failed') {
    const { status, error } = whenNotKnownWho(read.error);
    return Response.json({ data: null, meta: {}, errors: [error] }, { status });
  }
  if (read.kind === 'signedOut') return refuse(401, 'unauthenticated', 'Sign in again.', 'files.upload.signedOut');
  const { session } = read;
  const store = session.stores.find((candidate) => candidate.handle === handle);
  if (!store || store.id !== session.storeId) {
    return refuse(409, 'conflict', 'Another store is open in this browser.', 'files.upload.otherStore');
  }

  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  try {
    const answer = await sendUpload(
      `${API}${path}`,
      method,
      {
        'content-type': 'application/octet-stream',
        cookie: `df_session=${token}`,
        'x-store-handle': handle,
        ...(await visitorHeaders()),
      },
      request.body,
    );
    return new Response(answer.text, {
      status: answer.status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch {
    return refuse(502, 'internal_error', 'The upload did not reach the server.', 'files.upload.network');
  }
}
