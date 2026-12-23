'use client';

/**
 * Web · lib/unsaved-guard.ts
 * Asking before unsaved work is thrown away.
 *
 * Three ways out of a form: closing the tab, following a link, and pressing a
 * row of the rail, which navigates from code. The browser guards the first, the
 * click handler here the second, and `mayLeave` is what the shell asks for the
 * third.
 * Layer: web/lib.
 */

import { useEffect } from 'react';

let question: string | null = null;

/** True when nothing is unsaved, or when the person agrees to lose it. */
export function mayLeave(): boolean {
  if (question === null || window.confirm(question)) {
    question = null;
    return true;
  }
  return false;
}

export function useUnsavedGuard(dirty: boolean, message: string): void {
  useEffect(() => {
    if (!dirty) return undefined;
    question = message;

    const onUnload = (event: BeforeUnloadEvent) => {
      if (question !== null) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link || link.getAttribute('target') === '_blank') return;
      if (mayLeave()) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('beforeunload', onUnload);
    // Capturing, so it is asked before the router sees the click.
    document.addEventListener('click', onClick, true);
    return () => {
      question = null;
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, message]);
}
