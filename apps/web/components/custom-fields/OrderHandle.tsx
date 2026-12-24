'use client';

/**
 * Web · components/custom-fields/OrderHandle.tsx
 * Moves one row of a list: drag it, or focus it and use the arrow keys.
 *
 * The rows are the `data-order-row` children of the nearest `data-order`.
 * Nothing moves until the pointer is let go, so the row under it stays the one
 * that was taken hold of; `onOver` says where it would go.
 * Layer: web.
 */

import { useEffect, useRef } from 'react';

import { useTranslate } from '@deservefirst/ui';

export function OrderHandle({ name, at, count, disabled, onMove, onOver }: {
  readonly name: string;
  readonly at: number;
  readonly count: number;
  readonly disabled: boolean;
  onMove(to: number): void;
  onOver(to: number | null): void;
}) {
  const t = useTranslate();
  const button = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);

  // A row that changes its place in the document loses the focus it had.
  useEffect(() => {
    if (moved.current) button.current?.focus();
    moved.current = false;
  }, [at]);

  const placeAt = (handle: HTMLElement, y: number): number => {
    const own = handle.closest('[data-order-row]');
    return [...(own?.closest('[data-order]')?.querySelectorAll('[data-order-row]') ?? [])].filter((row) => {
      const { top, height } = row.getBoundingClientRect();
      return row !== own && top + height / 2 < y;
    }).length;
  };

  return (
    <button
      ref={button}
      type="button"
      className="df-menutree__handle"
      disabled={disabled || count < 2}
      aria-label={t('customField.order', { name, position: at + 1, count })}
      onKeyDown={(event) => {
        const to = event.key === 'ArrowUp' ? at - 1 : event.key === 'ArrowDown' ? at + 1 : null;
        if (to === null) return;
        event.preventDefault();
        if (to < 0 || to >= count) return;
        moved.current = true;
        onMove(to);
      }}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) onOver(placeAt(event.currentTarget, event.clientY));
      }}
      onPointerUp={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const to = placeAt(event.currentTarget, event.clientY);
        onOver(null);
        if (to !== at) onMove(to);
      }}
      onPointerCancel={() => onOver(null)}
    >
      <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden>
        {[3, 8, 13].flatMap((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />))}
      </svg>
    </button>
  );
}
