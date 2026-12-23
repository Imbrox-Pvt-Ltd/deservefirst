/**
 * UI · components/StreamedContent.tsx
 * Stands between an HTML element and content the server streams into it.
 *
 * A frame reaches the browser before the page inside it. When React waits for
 * that page as the DIRECT child of an element such as `<main>`, it starts the
 * element again without going back to its place in the server's HTML, compares
 * `<main>` with its own first child, and rebuilds the whole page (error #418).
 * Anything already typed is lost. React issue 37584; in the 19.2 that Next 15.5
 * carries.
 *
 * Waiting inside a component instead has no place to lose. It draws nothing of
 * its own. A plain fragment does not do: React looks straight through it.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

export function StreamedContent({ children }: { readonly children: ReactNode }): ReactNode {
  return children;
}
