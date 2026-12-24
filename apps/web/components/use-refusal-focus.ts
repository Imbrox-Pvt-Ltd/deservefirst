'use client';

/**
 * Web · components/use-refusal-focus.ts
 * Takes the reader to the reason something was not saved.
 *
 * On a long page the button is far below the banner. The button is disabled
 * while it works, so the focus falls off it, and on a phone nothing in view
 * changes. The focus goes to the reason, and the page scrolls with it.
 *
 * Told when the work has ended as well: the same refusal twice is the same
 * sentence, and it has to be found the second time too.
 * Layer: web.
 */

import { useEffect, useRef, type RefObject } from 'react';

export function useRefusalFocus(error: string | null, pending: boolean): RefObject<HTMLDivElement | null> {
  const reason = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error && !pending) reason.current?.focus();
  }, [error, pending]);
  return reason;
}
