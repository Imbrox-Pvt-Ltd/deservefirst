/**
 * Core · http/streamed-body.ts
 * What a route that streams its body is given.
 *
 * A body of a type the transport parses, JSON above all, is an object by the
 * time it gets here. Reading that as a stream failed as a fault of ours; it is
 * the wrong kind of body, and the caller is told which kind to send.
 * Layer: core.
 */

import { Readable } from 'node:stream';

export function streamedBody(body: unknown): AsyncIterable<Buffer> {
  if (body === undefined || body === null) return (async function* () {})();
  if (typeof (body as AsyncIterable<Buffer>)[Symbol.asyncIterator] === 'function') {
    return body as AsyncIterable<Buffer>;
  }
  throw Object.assign(new Error('Send the file itself, as application/octet-stream.'), {
    status: 415,
    code: 'validation_failed',
  });
}

/**
 * The same body, for a reader that may give up part way.
 *
 * Leaving a loop over a request closes its connection, so the refusal would
 * never arrive. The transport answers first and then drops the rest.
 */
export function leftOpen(stream: AsyncIterable<Buffer> | undefined): AsyncIterable<Buffer> {
  if (!(stream instanceof Readable)) return stream ?? streamedBody(undefined);
  return { [Symbol.asyncIterator]: () => stream.iterator({ destroyOnReturn: false }) as AsyncIterator<Buffer> };
}
