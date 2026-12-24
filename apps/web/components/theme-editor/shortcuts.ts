/**
 * Web · components/theme-editor/shortcuts.ts
 * The editor's keys: what each does, how it is written, and when it is heard.
 * Layer: web.
 */

import { useEffect, useRef } from 'react';

export type ShortcutId =
  | 'undo' | 'redo' | 'save' | 'help'
  | 'inspector' | 'device' | 'sections' | 'settings'
  | 'toggle' | 'remove' | 'previous' | 'next' | 'open' | 'expand' | 'collapse';

interface Keys {
  /** `Ctrl`, or `⌘` on a Mac. */
  readonly mod?: boolean;
  /** Both of them, with the Windows key in the place of `⌘`. */
  readonly both?: boolean;
  readonly shift?: boolean;
  readonly key: string;
  /** Digits are found by place: French keyboards write them with Shift. */
  readonly code?: string;
  /** Also heard while a text is being written. */
  readonly inText?: boolean;
}

export const SHORTCUTS: readonly { readonly group: string; readonly keys: readonly (readonly [ShortcutId, Keys])[] }[] = [
  {
    group: 'general',
    keys: [
      ['undo', { mod: true, key: 'z' }],
      ['redo', { mod: true, key: 'y' }],
      ['save', { mod: true, key: 's', inText: true }],
      ['help', { mod: true, key: '/', inText: true }],
    ],
  },
  {
    group: 'tools',
    keys: [
      ['inspector', { mod: true, shift: true, key: 'i' }],
      ['device', { both: true, key: 'i' }],
      ['sections', { both: true, key: '1', code: 'Digit1' }],
      ['settings', { both: true, key: '2', code: 'Digit2' }],
    ],
  },
  {
    group: 'parts',
    keys: [
      ['toggle', { mod: true, shift: true, key: 'h' }],
      ['remove', { shift: true, key: 'Backspace' }],
      ['previous', { shift: true, key: 'ArrowUp' }],
      ['next', { shift: true, key: 'ArrowDown' }],
      ['open', { shift: true, key: 'Enter' }],
      ['expand', { mod: true, shift: true, key: 'o' }],
      ['collapse', { mod: true, shift: true, key: 'p' }],
    ],
  },
];

const ALL = SHORTCUTS.flatMap(({ keys }) => keys);

/** What is pressed, as the event reports it. */
type Pressed = Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'key' | 'code'>;

export function shortcutFor(event: Pressed, inText: boolean): ShortcutId | null {
  if (event.altKey) return null;
  const both = event.metaKey && event.ctrlKey;
  const mod = event.metaKey !== event.ctrlKey;
  const key = event.key.toLowerCase();
  // The other way to redo that people know.
  if (!inText && mod && event.shiftKey && key === 'z') return 'redo';
  for (const [id, keys] of ALL) {
    if (inText && !keys.inText) continue;
    if (Boolean(keys.both) !== both || Boolean(keys.mod) !== mod) continue;
    // Some keyboards need Shift to write a slash or a digit.
    if (keys.key !== '/' && !keys.code && Boolean(keys.shift) !== event.shiftKey) continue;
    if (keys.code ? event.code === keys.code : key === keys.key.toLowerCase() || (keys.key === 'Backspace' && key === 'delete')) return id;
  }
  return null;
}

const SIGNS: Readonly<Record<string, string>> = { ArrowUp: '↑', ArrowDown: '↓', Enter: '↵', Backspace: '⌫' };

/** The keys as they are printed on this person's keyboard. */
export function shortcutKeys({ mod, both, shift, key }: Keys, mac: boolean): readonly string[] {
  return [
    ...(both ? (mac ? ['⌘', '⌃'] : ['Ctrl', 'Win']) : mod ? [mac ? '⌘' : 'Ctrl'] : []),
    ...(shift ? [mac ? '⇧' : 'Shift'] : []),
    SIGNS[key] ?? key.toUpperCase(),
  ];
}

export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform);

/** A box to write in. A tick box or a slider has no undo of its own to keep. */
const WRITES =
  'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"])';
/** Where Shift with an arrow or Enter already means something. */
const OWN_KEYS = 'input, select, [role="menu"], [role="toolbar"], [role="separator"]';

export function useShortcuts(run: Readonly<Record<ShortcutId, () => void>>): void {
  const now = useRef(run);
  now.current = run;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      const id = shortcutFor(event, at?.closest(WRITES) != null);
      if (!id) return;
      if (!event.metaKey && !event.ctrlKey && at?.closest(OWN_KEYS)) return;
      // A question on the screen is answered first; the browser's own Save helps nobody.
      if (document.querySelector('dialog[open]')) {
        if (id === 'save') event.preventDefault();
        return;
      }
      event.preventDefault();
      now.current[id]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
