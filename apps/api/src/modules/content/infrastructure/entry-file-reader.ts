/**
 * Content · infrastructure/entry-file-reader.ts
 * Starts the thread that reads a file of entries, and hands over its rows.
 * Layer: infrastructure.
 */

import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

import type { FileOfEntries, FileToRead } from '../application/entry-import-ports';
import { ContentInvariantError, type ContentRefusal, type CsvRow } from '../domain';

export type ReadMessage =
  | { readonly kind: 'plan'; readonly ignored: readonly string[]; readonly total: number }
  | { readonly kind: 'rows'; readonly rows: readonly CsvRow[] }
  | { readonly kind: 'end' }
  | { readonly kind: 'refused'; readonly reason: string | null; readonly params: Record<string, string | number>; readonly detail: string };

/** Fifty rows, each with 150 ms for its patterns, and some to spare. */
const SLOWEST_ANSWER_MS = 30_000;

/** Opens a file. Whoever opens one closes it, also when it was read to the end. */
export async function openEntryFile(job: FileToRead): Promise<FileOfEntries> {
  const worker = new Worker(join(__dirname, 'entry-import.worker.js'), {
    workerData: job,
    resourceLimits: { maxOldGenerationSizeMb: 256 },
    // Nothing of this process's settings is for a thread that reads a stranger's file.
    env: {},
  });

  const answer = () =>
    new Promise<ReadMessage>((resolve, reject) => {
      const done = (settle: () => void) => {
        clearTimeout(timer);
        worker.off('message', heard);
        worker.off('error', failed);
        worker.off('exit', gone);
        settle();
      };
      const heard = (message: ReadMessage) => done(() => resolve(message));
      const failed = (error: Error) => done(() => reject(error));
      const gone = () => done(() => reject(new Error('the thread reading an import ended')));
      const timer = setTimeout(() => failed(new Error('reading an import took too long')), SLOWEST_ANSWER_MS);
      worker.on('message', heard);
      worker.on('error', failed);
      worker.on('exit', gone);
    });

  const close = async () => {
    await worker.terminate();
  };
  const next = async () => {
    const waiting = answer();
    worker.postMessage('more');
    const message = await waiting;
    return message.kind === 'rows' ? message.rows : null;
  };

  try {
    const plan = await answer();
    if (plan.kind === 'plan') return { ignored: plan.ignored, total: plan.total, next, close };
    if (plan.kind === 'refused' && plan.reason) {
      throw new ContentInvariantError('csv', plan.detail, plan.reason as ContentRefusal, plan.params);
    }
    throw new Error(plan.kind === 'refused' ? plan.detail : 'an import was not read');
  } catch (error) {
    await close();
    throw error;
  }
}
