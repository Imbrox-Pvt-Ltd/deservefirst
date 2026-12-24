/**
 * Web · lib/part-read.ts
 * What a screen reads beside its record, each part by itself.
 *
 * A part that fails never costs the screen. But "nobody answered" is not
 * "there is none": such a part is named in `unread`, and the screen says so in
 * its place instead of leaving it out or drawing it empty. A refusal is an
 * answer, and that part stays away as it always did.
 * Layer: web/lib (server).
 */

import { apiFetch } from './api';
import { isNoAnswer } from './unreachable';

export type Part = 'seo' | 'translations' | 'revisions' | 'history' | 'policies' | 'navigation';

export function partReader() {
  const unread: Part[] = [];
  return {
    /** Complete once every `read` has settled. */
    unread: unread as readonly Part[],
    read: async <T>(part: Part, path: string): Promise<T | null> => {
      try {
        return (await apiFetch<T>(path)).data;
      } catch (error) {
        if (isNoAnswer(error)) unread.push(part);
        return null;
      }
    },
  };
}
