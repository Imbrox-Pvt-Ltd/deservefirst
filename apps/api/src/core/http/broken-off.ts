/**
 * Core · http/broken-off.ts
 * Whether a request failed because its sender went away in the middle.
 *
 * That is their connection and not a fault of ours. Anybody can do it as often
 * as they like, so it gets one line in the log and not a stack each time.
 *
 * All three are asked for: the stream's own code, a connection that is gone, and
 * a body that never all came. A disk or a storage that fails has another code,
 * or fails after the body has come, and stays an error.
 * Layer: core.
 */

import type { IncomingMessage } from 'node:http';

const CUT = new Set(['ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET']);

export function brokenOff(error: unknown, request: Pick<IncomingMessage, 'complete' | 'destroyed'>): boolean {
  const { code } = (error ?? {}) as { code?: unknown };
  return CUT.has(String(code)) && request.destroyed && !request.complete;
}
