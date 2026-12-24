'use client';

/**
 * UI · kit/Toast.tsx
 * A short word that something worked, at the top of the page.
 *
 * `toast()` is a plain function, so an action that ends after its screen has
 * gone can still say how it ended. The frame draws one `ToastHost` and the words
 * outlive the move from one screen to the next. For success only: what a person
 * must act on is a Banner, which does not leave by itself.
 * Layer: ui.
 */

import { useEffect, useState, useSyncExternalStore } from 'react';

import { Icon } from '../components/icons';
import { useTranslate } from '../i18n/provider';
import { Button } from './Button';

export interface ToastOptions {
  /** 5 seconds unless told otherwise; one with an action stays 10. */
  readonly duration?: number;
  readonly action?: { readonly content: string; onAction(): void };
}

interface Shown extends ToastOptions {
  readonly id: number;
  readonly message: string;
}

const NONE: readonly Shown[] = [];
let shown = NONE;
let last = 0;
const listeners = new Set<() => void>();

function show(next: readonly Shown[]): void {
  shown = next;
  for (const listener of listeners) listener();
}

const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Says `message`, already in the reader's language. The same words twice are said once. */
export function toast(message: string, options: ToastOptions = {}): void {
  last += 1;
  show([...shown.filter((entry) => entry.message !== message), { ...options, message, id: last }].slice(-3));
}

const dismiss = (id: number): void => show(shown.filter((entry) => entry.id !== id));

function Toast({ entry }: { readonly entry: Shown }) {
  const t = useTranslate();
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(() => dismiss(entry.id), entry.duration ?? (entry.action ? 10_000 : 5000));
    return () => clearTimeout(timer);
  }, [entry, held]);

  return (
    <div
      className="df-toast"
      // Nothing leaves while somebody is reading it or has the keyboard in it.
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{entry.message}</span>
      {entry.action ? (
        <Button
          variant="plain"
          onClick={() => {
            dismiss(entry.id);
            entry.action?.onAction();
          }}
        >
          {entry.action.content}
        </Button>
      ) : null}
      <button type="button" className="df-close" aria-label={t('kit.dismiss')} onClick={() => dismiss(entry.id)}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** One per frame. Always on the page, or the first words would not be read out. */
export function ToastHost() {
  const entries = useSyncExternalStore(listen, () => shown, () => NONE);
  return (
    <div className="df-toasts" role="status" aria-live="polite">
      {entries.map((entry) => <Toast key={entry.id} entry={entry} />)}
    </div>
  );
}
