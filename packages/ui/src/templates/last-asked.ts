/**
 * UI · templates/last-asked.ts
 * The address a list was last sent to, also while its rows are still on the way.
 *
 * Until they arrive the page has its old address. A filter chosen a moment after
 * a word was typed was added to that old one, and the word was lost.
 * Layer: ui.
 */

import { useRef } from 'react';

export interface LastAsked {
  /** Parameters of an address. Yours to change. */
  now(): URLSearchParams;
  /** What it is being sent to. */
  sent(to: URLSearchParams | string): void;
}

/** `current` is what the page has now. Once that changes, it is what counts. */
export function useLastAsked(current: string): LastAsked {
  const asked = useRef({ from: current, to: current });
  if (asked.current.from !== current) asked.current = { from: current, to: current };
  return {
    now: () => new URLSearchParams(asked.current.to),
    sent: (to) => {
      asked.current = { from: current, to: to.toString() };
    },
  };
}
