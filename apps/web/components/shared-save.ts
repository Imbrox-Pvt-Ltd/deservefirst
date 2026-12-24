'use client';

/**
 * Web · components/shared-save.ts
 * Lets a card be saved and discarded by the one bar of its page.
 *
 * A bar that counted only its own fields said "Saved" and went away while
 * another card still held something nobody had saved.
 * Layer: web.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';

interface Part {
  /** Whether it was taken. It says itself why not; no answer at all rejects. */
  save(): Promise<boolean>;
  discard(): void;
}

interface Bar {
  join(part: Part | null): void;
  /** Something in the part is unsaved. */
  setDirty(dirty: boolean): void;
  /** Saves the whole page, for Enter in the part's own fields. */
  submit(): void;
}

export const SharedSave = createContext<Bar | null>(null);

/** For the card: takes part in the page's bar. */
export function useSharedSave(dirty: boolean, part: Part): () => void {
  const bar = useContext(SharedSave);
  const now = useRef(part);
  now.current = part;
  useEffect(() => {
    bar?.join({ save: () => now.current.save(), discard: () => now.current.discard() });
    return () => bar?.join(null);
  }, [bar]);
  useEffect(() => {
    bar?.setDirty(dirty);
    return () => bar?.setDirty(false);
  }, [bar, dirty]);
  return () => bar?.submit();
}

/** For the page: the card that joined, and what to give `SharedSave`. */
export function usePartToSave(submit: () => void) {
  const part = useRef<Part | null>(null);
  const [dirty, setDirty] = useState(false);
  const latest = useRef(submit);
  latest.current = submit;
  const bar = useMemo<Bar>(
    () => ({
      join: (joined) => {
        part.current = joined;
      },
      setDirty,
      submit: () => latest.current(),
    }),
    [],
  );
  return { bar, dirty, part };
}
