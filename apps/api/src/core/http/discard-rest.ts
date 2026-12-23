/**
 * core/http · discard-rest.ts
 * Reads and drops what is left of a body that was refused part way.
 *
 * Left alone, the rest sits on the connection and the next request sent down it
 * is never answered; the admin keeps a few connections for everything, so one
 * refused upload could hang any screen. Closing at once is no better: it often
 * destroys the refusal before the sender has read it.
 *
 * Bounded both ways, so nobody can hold a connection by never finishing.
 * Layer: core.
 */

import type { Readable } from 'node:stream';

const MOST_BYTES = 64 * 1024 * 1024;
const MOST_MS = 10_000;

export function discardRest(body: Readable): void {
  if (body.readableEnded || body.destroyed) return;
  let left = MOST_BYTES;
  const timer = setTimeout(() => body.destroy(), MOST_MS);
  timer.unref();
  body.once('close', () => clearTimeout(timer));
  body.once('end', () => clearTimeout(timer));
  body.on('error', () => undefined);
  body.on('data', (chunk: Buffer) => {
    left -= chunk.length;
    if (left < 0) body.destroy();
  });
}
