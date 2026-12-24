'use client';

/**
 * Web · components/theme-editor/Splitter.tsx
 * The line between the list and the settings under it, which can be moved.
 * Layer: web.
 */

import { useState, type RefObject } from 'react';

import { useTranslate } from '@deservefirst/ui';

const LEAST = 20;
const MOST = 85;

export function Splitter({ columns }: { readonly columns: RefObject<HTMLDivElement | null> }) {
  const t = useTranslate();
  /** How much of the height the settings take, in percent. */
  const [share, setShare] = useState(55);
  const set = (next: number) => {
    const kept = Math.round(Math.max(LEAST, Math.min(MOST, next)));
    setShare(kept);
    columns.current?.style.setProperty('--theme-editor-split', `${kept}%`);
  };
  return (
    <div
      role="separator"
      className="theme-editor__divider"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t('themes.editor.split')}
      aria-valuemin={LEAST}
      aria-valuemax={MOST}
      aria-valuenow={share}
      onKeyDown={(event) => {
        const by = event.key === 'ArrowUp' ? 5 : event.key === 'ArrowDown' ? -5 : 0;
        if (by === 0) return;
        event.preventDefault();
        set(share + by);
      }}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        const box = columns.current?.getBoundingClientRect();
        if (box && event.currentTarget.hasPointerCapture(event.pointerId)) set(((box.bottom - event.clientY) / box.height) * 100);
      }}
    />
  );
}
