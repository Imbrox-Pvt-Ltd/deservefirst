'use client';

/**
 * Web · components/theme-editor/EditorFrame.tsx
 * The window the theme editor, or one file, has to itself: no menu, no search, no top bar.
 * Layer: web.
 */

import { createContext, type ReactNode } from 'react';

import { StreamedContent, TYPE, color } from '@deservefirst/ui';

/** The address of the editor, in any store. */
export const isThemeEditor = (pathname: string): boolean => /^\/store\/[^/]+\/themes\/[^/]+\/editor\/?$/.test(pathname);

/** The addresses that have the window to themselves: the editor, and one file. */
export const hasWholeWindow = (pathname: string): boolean =>
  isThemeEditor(pathname) || /^\/store\/[^/]+\/content\/files\/[^/]+\/edit\/?$/.test(pathname);

interface Place {
  readonly brand: string;
  /** The store's name. */
  readonly place: string;
}

/** Where the editor is, for the name of the browser's tab. */
export const EditorPlace = createContext<Place | undefined>(undefined);

export function EditorFrame({ children, brand, place }: Place & { readonly children: ReactNode }) {
  return (
    <EditorPlace value={{ brand, place }}>
      {/* What is still to do about the account is said on every other page. */}
      <style>{'.te-window .df-notices { display: none !important; }'}</style>
      <main
        className="df-shell te-window"
        style={{
          display: 'block',
          height: '100dvh',
          overflowY: 'auto',
          position: 'relative',
          background: color('surface'),
          fontSize: TYPE.bodyMd.fontSize,
        }}
      >
        <StreamedContent>{children}</StreamedContent>
      </main>
    </EditorPlace>
  );
}
