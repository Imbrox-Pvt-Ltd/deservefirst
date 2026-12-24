'use client';

/**
 * Web · components/theme-editor/AddPicker.tsx
 * What can be added here, with a search over it.
 *
 * Placed on the window and not in the list, which would cut it off.
 * Layer: web.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { Text, TextField, useTranslate } from '@deservefirst/ui';

import { Glyph } from './glyphs';
import { Tool } from './Tool';

export interface Addable {
  readonly key: string;
  readonly name: string;
  /** What it is a version of, when its name does not say so. */
  readonly of?: string;
  readonly full?: boolean;
  readonly onAdd: () => void;
}

const HEIGHT = 380;

export function AddPicker({
  label,
  search,
  disabled,
  full,
  items,
}: {
  readonly label: string;
  readonly search: string;
  readonly disabled: boolean;
  /** Said in place of adding, when there is room for none of them. */
  readonly full?: string;
  readonly items: readonly Addable[];
}) {
  const t = useTranslate();
  const root = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ readonly left: number; readonly top: number } | null>(null);
  const [words, setWords] = useState('');
  const open = place !== null;

  const wanted = words.trim().toLowerCase();
  const found = items.filter(({ name, of = '' }) => `${name} ${of}`.toLowerCase().includes(wanted));

  const close = (back = true) => {
    setPlace(null);
    if (back) root.current?.querySelector('button')?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    root.current?.querySelector('input')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setPlace(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const show = () => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    setWords('');
    setPlace({
      left: Math.max(8, Math.min(box.left, window.innerWidth - 308)),
      top: Math.max(8, Math.min(box.bottom + 4, window.innerHeight - HEIGHT - 8)),
    });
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
    const stops = [...(root.current?.querySelectorAll<HTMLElement>('input, [data-add]:not(:disabled)') ?? [])];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    stops[(at + step + stops.length) % stops.length]?.focus();
  };

  return (
    <div
      ref={root}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) close(false);
      }}
    >
      <Tool
        label={full ? `${label}. ${full}` : label}
        className="te-add"
        disabled={disabled || full !== undefined}
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
      >
        <Glyph name="add" />
        {label}
      </Tool>
      {place ? (
        <div role="group" aria-label={label} className="te-picker" style={place}>
          <TextField label={search} labelHidden placeholder={search} value={words} onChange={setWords} autoComplete="off" />
          <div className="te-picker__list">
            {found.map(({ key, name, of, full: taken, onAdd }) => (
              <button
                key={key}
                type="button"
                data-add
                className="te-picker__item"
                disabled={taken}
                onClick={() => {
                  close();
                  onAdd();
                }}
              >
                {name}
                {of ? (
                  <Text as="span" variant="bodySm" tone="subdued">
                    {` · ${of}`}
                  </Text>
                ) : null}
              </button>
            ))}
            <div role="status">
              {found.length === 0 ? (
                <Text as="p" tone="subdued">
                  {t('themes.add.noMatch', { term: words.trim() })}
                </Text>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
