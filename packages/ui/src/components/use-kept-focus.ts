/**
 * UI · components/use-kept-focus.ts
 * What had the focus was taken off the page: the page itself takes it.
 *
 * A row is deleted, a bar of actions goes with the selection, a new record
 * becomes an existing one. The browser then leaves the focus nowhere, and the
 * next Tab starts at the top of the document, before the navigation. A screen
 * that puts the focus somewhere better does so later, and wins.
 * Layer: ui.
 */

import { useEffect, type RefObject } from 'react';

export function useKeptFocus(page: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const main = page.current;
    if (!main || typeof MutationObserver === 'undefined') return undefined;
    let last: Element | null = null;
    const onFocus = (event: FocusEvent) => {
      last = event.target as Element;
    };
    const watch = new MutationObserver(() => {
      if (!last || last.isConnected) return;
      last = null;
      if (document.activeElement === document.body) main.focus({ preventScroll: true });
    });
    main.addEventListener('focusin', onFocus);
    watch.observe(main, { childList: true, subtree: true });
    return () => {
      main.removeEventListener('focusin', onFocus);
      watch.disconnect();
    };
  }, [page]);
}
