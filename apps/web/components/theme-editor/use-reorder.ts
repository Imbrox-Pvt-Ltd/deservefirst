/**
 * Web · components/theme-editor/use-reorder.ts
 * Dragging one of a list's rows to another place in the same list.
 *
 * Pointer events rather than the browser's own drag and drop, which does not
 * exist on a touch screen. The rows stay where they are until the drop: moving
 * the one that is held would make the browser let go of it.
 * Layer: web.
 */

import { useRef, useState, type PointerEvent } from 'react';

/** Where the held row lands, given the middles of all the others from top to bottom. */
export const placeAt = (middles: readonly number[], y: number): number => middles.filter((middle) => middle < y).length;

const EDGE = 40;

/** Moves the nearest list that scrolls when the pointer is at one of its ends. */
function scrollNear(from: Element | null, y: number): void {
  for (let at = from; at; at = at.parentElement) {
    if (at.scrollHeight <= at.clientHeight || getComputedStyle(at).overflowY === 'visible') continue;
    const { top, bottom } = at.getBoundingClientRect();
    if (y < top + EDGE) at.scrollTop -= 12;
    else if (y > bottom - EDGE) at.scrollTop += 12;
    return;
  }
}

export function useReorder(count: number, onMove: (from: number, to: number) => void) {
  const list = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ readonly from: number; readonly to: number } | null>(null);
  const start = useRef<number | null>(null);

  const stop = () => {
    start.current = null;
    setHeld(null);
  };

  /** For the handle of the row at `from`. */
  const handle = (from: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.focus();
      start.current = event.clientY;
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (start.current === null) return;
      // A press that shook a little is not a drag.
      if (!held && Math.abs(event.clientY - start.current) < 4) return;
      scrollNear(list.current, event.clientY);
      const middles = [...(list.current?.children ?? [])]
        .filter((row) => row.hasAttribute('data-part'))
        .filter((_, index) => index !== from)
        .map((row) => {
          const { top, height } = row.getBoundingClientRect();
          return top + height / 2;
        });
      setHeld({ from, to: placeAt(middles, event.clientY) });
    },
    onPointerUp: () => {
      if (held && held.to !== held.from) onMove(held.from, held.to);
      stop();
    },
    onPointerCancel: stop,
  });

  /** The line that shows where it would land, for the row at `index`. */
  const mark = (index: number): 'top' | 'bottom' | null => {
    if (!held || held.to === held.from || index === held.from) return null;
    const place = index > held.from ? index - 1 : index;
    if (place === held.to) return 'top';
    return held.to === count - 1 && place === count - 2 ? 'bottom' : null;
  };

  return { list, handle, mark, held: held?.from ?? null, cancel: stop };
}
