'use client';

/**
 * Web · components/theme-editor/ActionMenu.tsx
 * A button that opens a short list of actions.
 *
 * Follows the menu pattern: arrow keys move, Escape closes and returns focus to
 * the button, and leaving the menu closes it. It is placed on the window: the
 * list its button stands in would cut it off.
 * Layer: web.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { RADIUS, SPACE, TYPE, color } from '@deservefirst/ui';

import { Tool } from './Tool';

export interface MenuItem {
  readonly content: string;
  readonly onAction: () => void;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
}

const WIDTH = 220;

export function ActionMenu({
  label,
  children,
  items,
  disabled,
  align = 'end',
  plain,
}: {
  /** Says whose menu it is, for a reader who hears only the button. */
  readonly label: string;
  readonly children: ReactNode;
  readonly items: readonly MenuItem[];
  readonly disabled?: boolean;
  readonly align?: 'start' | 'end';
  /** Drawn as one of a row's small icons, or as plain words. */
  readonly plain: 'icon' | 'words';
}) {
  const [place, setPlace] = useState<{ readonly left: number; readonly top: number } | null>(null);
  const open = place !== null;
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const entries = () =>
    [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].filter(
      (entry) => !entry.disabled,
    );

  useEffect(() => {
    if (!open) return undefined;
    entries()[0]?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setPlace(null);
    };
    // What it belongs to moves away under it.
    const scrolled = (event: Event) => {
      if (!list.current?.contains(event.target as Node)) setPlace(null);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', scrolled, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('scroll', scrolled, true);
    };
  }, [open]);

  const show = () => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    const height = Math.min(360, items.length * 34 + 10);
    setPlace({
      left: Math.max(8, Math.min(align === 'end' ? box.right - WIDTH : box.left, window.innerWidth - WIDTH - 8)),
      top: Math.max(8, Math.min(box.bottom + 4, window.innerHeight - height - 8)),
    });
  };

  const close = () => {
    setPlace(null);
    root.current?.querySelector('button')?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  };

  return (
    <div
      ref={root}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setPlace(null);
      }}
    >
      <Tool
        label={label}
        small={plain === 'icon'}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
      >
        {children}
      </Tool>
      {place ? (
        <div
          ref={list}
          role="menu"
          aria-label={label}
          style={{
            position: 'fixed',
            ...place,
            zIndex: 30,
            boxSizing: 'border-box',
            width: WIDTH,
            maxHeight: 360,
            overflowY: 'auto',
            padding: SPACE['100'],
            background: color('surface'),
            border: `1px solid ${color('border')}`,
            borderRadius: RADIUS['200'],
            boxShadow: '0 8px 24px rgba(0,0,0,0.16)',
          }}
        >
          {items.map((item) => (
            <button
              key={item.content}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              onClick={() => {
                close();
                item.onAction();
              }}
              onPointerEnter={(event) => event.currentTarget.focus()}
              style={{
                display: 'block',
                width: '100%',
                padding: `${SPACE['200']} ${SPACE['300']}`,
                border: 0,
                borderRadius: RADIUS['100'],
                background: 'transparent',
                color: color(item.disabled ? 'textDisabled' : item.destructive ? 'criticalText' : 'text'),
                font: 'inherit',
                fontSize: TYPE.bodyMd.fontSize,
                textAlign: 'start',
                cursor: item.disabled ? 'default' : 'pointer',
              }}
            >
              {item.content}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
