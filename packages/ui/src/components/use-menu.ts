/**
 * UI · components/use-menu.ts
 * What an open menu owes the person using it.
 *
 * Escape closes it and gives the focus back; the arrows walk it; a press
 * anywhere else closes it AND does what was pressed. There is no overlay: one
 * would swallow that press, and the page would look frozen for a click.
 * Layer: ui.
 */

import { useEffect, useRef, type RefObject } from 'react';

export function useMenu(open: boolean, close: () => void): RefObject<HTMLDivElement | null> {
  /** On the element that holds both the button and the list. */
  const holder = useRef<HTMLDivElement>(null);
  const closing = useRef(close);
  closing.current = close;

  useEffect(() => {
    if (!open) return undefined;
    const items = (): HTMLElement[] =>
      Array.from(holder.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    items()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // The drawer behind it listens for the same key, and stays
        // open. This listener captures, so stopping here is in time.
        event.stopPropagation();
        closing.current();
        holder.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
        return;
      }
      if (event.key === 'Tab') return closing.current();
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      const all = items();
      if (step === 0 || all.length === 0) return;
      event.preventDefault();
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + step + all.length) % all.length]!.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!holder.current?.contains(event.target as Node)) closing.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return holder;
}
