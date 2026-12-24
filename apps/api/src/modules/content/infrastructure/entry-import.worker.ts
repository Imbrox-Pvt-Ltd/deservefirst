/**
 * Content · infrastructure/entry-import.worker.ts
 * Reads a file of entries on a thread of its own, so that a long one, or a
 * field with a slow pattern, holds up nobody's request.
 *
 * It is given the file and the fields, and answers with checked rows. It has
 * no database and no network: what the rows point at is looked up by whoever
 * started it.
 * Layer: infrastructure.
 */

import { parentPort, workerData } from 'node:worker_threads';

import { planCsv, readCsvRow } from '../domain/entry-csv';
import type { FileToRead } from '../application/entry-import-ports';
import type { ReadMessage } from './entry-file-reader';

/** Rows in one message. The next is made only when it is asked for, so none pile up. */
const AT_ONCE = 50;

const { csv, fields, timeZone, after } = workerData as FileToRead;
const say = (message: ReadMessage) => parentPort?.postMessage(message);

try {
  const plan = planCsv(csv, { fields });
  say({ kind: 'plan', ignored: plan.ignored, total: plan.lines.length });
  const unread = plan.lines.filter(({ row }) => row > after);
  let at = 0;
  parentPort?.on('message', () => {
    const lines = unread.slice(at, (at += AT_ONCE));
    if (lines.length === 0) {
      say({ kind: 'end' });
      parentPort?.close();
      return;
    }
    say({ kind: 'rows', rows: lines.map((line) => readCsvRow(plan, line, timeZone)) });
  });
} catch (error) {
  const { reason, params, message } = error as { reason?: string; params?: Record<string, string | number>; message: string };
  say({ kind: 'refused', reason: reason ?? null, params: params ?? {}, detail: message });
}
