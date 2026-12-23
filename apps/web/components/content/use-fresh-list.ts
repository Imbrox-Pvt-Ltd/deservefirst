'use client';

/**
 * Web · components/content/use-fresh-list.ts
 * Draws a list again when Back returns to one drawn before an edit.
 *
 * Going forward to a list always reads it. Going Back shows the copy the
 * browser kept, which still has the old title. The list is told apart by when
 * the server drew it, so one that is already current is not read twice.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

let edits = 0;
/** For each drawing of a list, how many edits had been made when it was first seen. */
const seen = new Map<number, number>();

export const contentWasEdited = (): void => {
  edits += 1;
};

export function useFreshList(drawnAt: number): void {
  const router = useRouter();
  useEffect(() => {
    const before = seen.get(drawnAt);
    if (before === undefined) seen.set(drawnAt, edits);
    else if (before < edits) router.refresh();
  }, [drawnAt, router]);
}
