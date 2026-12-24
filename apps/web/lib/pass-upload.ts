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
import { keptFor } from './kept-for';
import { visitorHeaders } from './request-facts';
import { AnswerLostError, sendUpload, whenNotKnownWho } from './send-upload';
import { readSession } from './stores';
import { uploadOutcomes, type UploadOutcome } from './upload-outcomes';

const API = `${process.env.API_URL ?? 'http://127.0.0.1:4000'}/2026-01`;

function refuse(status: number, code: string, detail: string, reason?: string): Response {
  return Response.json({ data: null, meta: {}, errors: [{ code, detail, reason }] }, { status });
}

const passedOn = (text: string, status: number): Response =>
  new Response(text, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const lost = (): Response =>
  refuse(502, 'internal_error', 'It is not known whether the upload was stored.', 'files.upload.notKnown');

const NOT_STORED: UploadOutcome = { state: 'notStored' };
const sessionToken = async (): Promise<string> => (await cookies()).get(SESSION_COOKIE)?.value ?? '';

/** How an upload of this person's ended, when its connection was cut. */
export async function uploadOutcome(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const read = await readSession();
  // No answer says nothing about the upload either, so the browser asks again.
  if (read.kind === 'failed') return refuse(503, 'internal_error', 'Try again in a moment.', 'error.busy');
  if (read.kind === 'signedOut') return refuse(401, 'unauthenticated', 'Sign in again.', 'files.upload.signedOut');
  const sender = keptFor(read.session, await sessionToken(), (await params).handle);
  const id = new URL(request.url).searchParams.get('sent') ?? '';
  return Response.json(uploadOutcomes.get(sender, id), { headers: { 'cache-control': 'no-store' } });
}

/** A browser still sending more than this has its answer long before the end. */
const LARGEST_REST = 32 * 1024 * 1024;

/**
 * The body to pass on, and a way to read what is left of it once it is refused.
 *
 * An answer given before the body was read can leave the connection standing:
 * the next request on it is never looked at, and some seconds later it is
 * closed. A browser that kept it for the second try then heard "connection
 * lost" from a server that was back. Passing the body on by hand keeps hold of
 * it when the sending fails, which would otherwise drop it.
 */
function keptBody(body: ReadableStream<Uint8Array> | null) {
  if (!body) return { stream: null, readRest: async () => {} };
  const reader = body.getReader();
  const stream = new ReadableStream<Uint8Array>(
    {
      async pull(to) {
        const { done, value } = await reader.read();
        if (done) to.close();
        else to.enqueue(value);
      },
    },
    // Nothing is read ahead of what the API takes.
    { highWaterMark: 0 },
  );
  const readRest = async (): Promise<void> => {
    try {
      for (let left = LARGEST_REST; left > 0; ) {
        const { done, value } = await reader.read();
        if (done) return;
        left -= value.length;
      }
      await reader.cancel();
    } catch {
      // The browser went away: there is no connection left to keep.
    }
  };
  return { stream, readRest };
}

/** `path` is the API's, after the version. */
export async function passUpload(
  request: Request,
  handle: string,
  method: 'POST' | 'PUT',
  path: string,
): Promise<Response> {
  const { stream, readRest } = keptBody(request.body);
  const answer = await pass(request, stream, handle, method, path);
  void readRest();
  return answer;
}

async function pass(
  request: Request,
  body: ReadableStream<Uint8Array> | null,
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

  // Only now: nothing is remembered for somebody the API has not confirmed.
  const token = await sessionToken();
  const sender = keptFor(session, token, handle);
  const id = request.headers.get('x-df-upload-id')?.slice(0, 64);
  const note = (outcome: UploadOutcome) => {
    if (id) uploadOutcomes.set(sender, id, outcome);
  };
  const before = id ? await uploadOutcomes.ended(sender, id) : null;
  if (before?.state === 'answered') return passedOn(before.answer, before.status);
  if (before?.state === 'notKnown') return lost();
  note({ state: 'underWay' });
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
      body,
    );
    note({ state: 'answered', answer: answer.text, status: answer.status });
    return passedOn(answer.text, answer.status);
  } catch (error) {
    const mayBeStored = error instanceof AnswerLostError;
    note(mayBeStored ? { state: 'notKnown' } : NOT_STORED);
    return mayBeStored
      ? lost()
      : refuse(502, 'internal_error', 'The upload did not reach the server.', 'files.upload.network');
  }
}
