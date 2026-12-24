/**
 * Web · components/theme-editor/EditorFrame.tsx
 * The window the theme editor has to itself: no menu, no search, no top bar.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { StreamedContent } from '@deservefirst/ui';

/** The address of the editor, in any store. */
export const isThemeEditor = (pathname: string): boolean => /^\/store\/[^/]+\/themes\/editor\/?$/.test(pathname);

export function EditorFrame({ children }: { readonly children: ReactNode }) {
  return (
    <main className="df-shell" style={{ display: 'block', height: '100dvh', overflowY: 'auto', position: 'relative' }}>
      <StreamedContent>{children}</StreamedContent>
    </main>
  );
}
