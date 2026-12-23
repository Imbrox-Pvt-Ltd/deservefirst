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
  return new Promise((resolve, reject) => {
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
