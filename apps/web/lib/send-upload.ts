/**
 * Web · lib/send-upload.ts
 * Passes an upload on to the API a piece at a time, keeping none of it.
 *
 * Not `fetch`. It copies a streamed body so that it could send it again after a
 * redirect, and keeps that copy until the end: three videos of a gigabyte held
 * three gigabytes here, for as long as they took. This reads from the browser
 * only as fast as the API takes it, whatever the size and however slow either is.
 *
 * A refusal can arrive before the body has all been sent. It is returned at once.
 * Only silence is timed, so a slow connection is fine and a dead one is not.
 * Layer: web/lib (server only).
 */

import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Longer than storing a gigabyte takes once it has all arrived. */
const SILENCE_MS = 10 * 60 * 1000;

/**
 * What to say when nobody could tell us whose upload this is: never "signed out",
 * which would not be true. Asked too often or busy is a pause, and the browser
 * tries again by itself; anything else is a server that did not answer.
 */
export function whenNotKnownWho(error: unknown): { status: number; error: Record<string, unknown> } {
  const { status, params } = (error ?? {}) as { status?: number; params?: { seconds?: number } };
  if (status !== 429 && status !== 503) {
    return {
      status: 502,
      error: { code: 'internal_error', detail: 'The upload did not reach the server.', reason: 'files.upload.network' },
    };
  }
  const [code, reason] = status === 429 ? ['rate_limited', 'error.rateLimited'] : ['internal_error', 'error.busy'];
  return { status, error: { code, detail: 'Try again in a moment.', reason, params: { seconds: params?.seconds ?? 3 } } };
}

/** Thrown when the API had been given the whole file: it may have stored it. */
export class AnswerLostError extends Error {}

export interface UploadAnswer {
  readonly status: number;
  readonly text: string;
}

export function sendUpload(
  target: string,
  method: 'POST' | 'PUT',
  headers: Readonly<Record<string, string>>,
  body: ReadableStream<Uint8Array> | null,
  silenceMs: number = SILENCE_MS,
): Promise<UploadAnswer> {
  const url = new URL(target);
  return new Promise((resolve, fail) => {
    const reject = (cause: Error & { code?: string }) =>
      fail(request.writableEnded && cause.code !== 'ECONNREFUSED' ? new AnswerLostError(cause.message, { cause }) : cause);
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, { method, headers }, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('end', () => resolve({ status: response.statusCode ?? 502, text: Buffer.concat(parts).toString() }));
      response.on('error', reject);
    });
    request.setTimeout(silenceMs, () => request.destroy(new Error('The API went quiet.')));
    request.on('error', reject);
    if (!body) return void request.end();
    // Rejected too when the browser goes away, which is what tells the API.
    pipeline(Readable.fromWeb(body as never), request).catch(reject);
  });
}
