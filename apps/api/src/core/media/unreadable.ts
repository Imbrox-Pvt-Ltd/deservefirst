/**
 * Core · media/unreadable.ts
 * The one line between a file that cannot be read and a server that could not.
 *
 * "This file makes no sense" is an answer about the file: it stays as it is, is
 * sent, and its owner is told. A disk that fails, memory that runs out or storage
 * that says nothing is no answer at all: somebody has to ask again. Only what is
 * named here counts as the first. Everything else is thrown on, and nobody may
 * turn it into a word about the file.
 * Layer: core (pure).
 */

/** The file itself cannot be followed any further. */
export class Unreadable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Unreadable';
  }
}

/** What a buffer says when a file names a place that it does not have. Memory that ran out has no such code. */
const OUTSIDE = new Set(['ERR_OUT_OF_RANGE', 'ERR_BUFFER_OUT_OF_BOUNDS']);

/** What `work` found, or `unreadable` when the file is at fault. Any other failure is thrown on. */
export function readable<T>(work: () => T, unreadable: T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof Unreadable || OUTSIDE.has(String((error as { code?: unknown } | null)?.code))) return unreadable;
    throw error;
  }
}
