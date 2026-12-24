'use client';

/**
 * UI · components/window-title.ts
 * The name of the browser tab: "Store · Screen · Brand".
 *
 * The frame says where somebody is and the page says what it shows, so no
 * screen has to think of it. It is also what a screen reader says after a
 * change of page, and what the browser's history lists.
 * Layer: ui.
 */

import { createContext, useContext, useEffect } from 'react';

export interface WindowPlace {
  readonly brand: string;
  /** The store or the organisation. Absent on screens that belong to none. */
  readonly place?: string;
}

export const WindowPlaceContext = createContext<WindowPlace | null>(null);

export const windowTitle = ({ brand, place }: WindowPlace, screen: string): string =>
  [place, screen, brand].filter((part, at, all) => part && all.indexOf(part) === at).join(' · ');

/** `within` for a screen that is not inside a frame. */
export function useWindowTitle(screen: string | undefined, within?: WindowPlace): void {
  const around = useContext(WindowPlaceContext);
  const whole = around ?? within;
  const title = whole && screen ? windowTitle(whole, screen) : null;

  useEffect(() => {
    if (!title) return undefined;
    const set = () => {
      if (document.title !== title) document.title = title;
    };
    set();
    // The router puts the application's own title back when it arrives somewhere,
    // which can be after the page was drawn.
    if (typeof MutationObserver === 'undefined') return undefined;
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [title]);
}
