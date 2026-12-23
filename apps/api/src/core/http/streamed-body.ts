/**
 * Core · http/streamed-body.ts
 * What a route that streams its body is given.
 *
 * A body of a type the transport parses, JSON above all, is an object by the
 * time it gets here. Reading that as a stream failed as a fault of ours; it is
 * the wrong kind of body, and the caller is told which kind to send.
 * Layer: core.
 */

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
