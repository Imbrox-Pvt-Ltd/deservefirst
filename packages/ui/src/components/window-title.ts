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

import { themeMeta } from '../theme/tokens';

export interface WindowPlace {
  readonly brand: string;
  /** The store or the organisation. Absent on screens that belong to none. */
  readonly place?: string;
}

export const WindowPlaceContext = createContext<WindowPlace | null>(null);

export const windowTitle = ({ brand, place }: WindowPlace, screen: string): string =>
  [place, screen, brand].filter((part, at, all) => part && all.indexOf(part) === at).join(' · ');

/** Who has named the tab, the latest last. Only the latest may: two that both insist never stop. */
const naming: (() => void)[] = [];

export function useWindowTitle(screen: string | undefined, within?: WindowPlace): void {
  const around = useContext(WindowPlaceContext);
  const title = screen ? windowTitle(around ?? within ?? { brand: themeMeta.platformName }, screen) : null;

  useEffect(() => {
    if (!title) return undefined;
    const set = () => {
      if (naming.at(-1) === set && document.title !== title) document.title = title;
    };
    const leave = () => {
      naming.splice(naming.indexOf(set), 1);
      naming.at(-1)?.();
    };
    naming.push(set);
    set();
    // The router puts the application's own title back when it arrives somewhere,
    // which can be after the page was drawn.
    if (typeof MutationObserver === 'undefined') return leave;
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      leave();
    };
  }, [title]);
}
