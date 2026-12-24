/**
 * Files · domain/cleaning.ts
 * Which files are cleaned of what a camera notes, and how far one has come.
 * Layer: domain (pure).
 */

import { PICTURES_WITH_NOTES } from '../../../core/media';

/** A file whose stored bytes say nothing about who took them. */
export const CLEANED = 1;
/** As far as it could be read. A note may still be in the rest, and nothing more can be done. */
export const NOT_CHECKED = 2;
/** Below zero is how many tries failed for a reason that is not the file's. From this many on, one is made only now and then. */
export const SELDOM = -5;

/** Whether files that failed often are tried in this minute: the first five of every hour. */
export const triesSeldom = (now: Date): boolean => now.getUTCMinutes() < 5;

export const TYPES_TO_CLEAN: readonly string[] = [...PICTURES_WITH_NOTES, 'video/mp4', 'video/quicktime'];
