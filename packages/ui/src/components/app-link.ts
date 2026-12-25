/**
 * UI · components/app-link.ts
 * A link the application follows itself, and the browser still understands.
 *
 * A plain click goes through the shell, which knows about unsaved changes and
 * does not reload the page. Anything else belongs to the browser: a new tab, a
 * new window, the address in the status bar.
 * Layer: ui.
 */

import type { MouseEvent } from 'react';

export const isPlainClick = (event: {
  readonly button: number;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}): boolean =>
  event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** Spread on an `<a>`. */
export const appLink = (href: string, follow?: () => void) => ({
  href,
  onClick: (event: MouseEvent) => {
    // A row around the link has its own click, and one press is one move.
    event.stopPropagation();
    // Nobody to follow it: the browser does, as with any link.
    if (!follow || !isPlainClick(event)) return;
    event.preventDefault();
    follow();
  },
});
