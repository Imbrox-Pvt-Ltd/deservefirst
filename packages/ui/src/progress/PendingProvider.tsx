'use client';

/**
 * UI · progress/PendingProvider.tsx
 * Knows whether anything, anywhere, is in flight.
 *
 * A COUNTER rather than a boolean. Two requests overlapping is ordinary — a
 * save while a list refreshes — and with a boolean the first one to finish
 * turns the indicator off while the second is still running, which is worse
 * than no indicator: it says "done" when it is not.
 *
 * This only reports. It does not disable anything and it does not block the
 * page, because the whole point is that one control can be busy while the rest
 * of the screen stays usable.
 * Layer: ui.
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface PendingContextValue {
  readonly active: boolean;
  readonly begin: () => void;
  readonly end: () => void;
}

/**
 * The default is inert on purpose. A component used outside the provider — in
 * a test, or a screen that has not been wrapped yet — should still work; it
 * just does not contribute to the global indicator.
 */
const PendingContext = createContext<PendingContextValue>({
  active: false,
  begin: () => {},
  end: () => {},
});

export function useGlobalPending(): PendingContextValue {
  return useContext(PendingContext);
}

export function PendingProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);

  const begin = useCallback(() => setCount((n) => n + 1), []);
  // Floored at zero: an `end` without a matching `begin` — a double-finally, a
  // remounted component — must not drive the count negative and wedge the
  // indicator permanently off.
  const end = useCallback(() => setCount((n) => Math.max(0, n - 1)), []);

  const value = useMemo(
    () => ({ active: count > 0, begin, end }),
    [count, begin, end],
  );

  return <PendingContext.Provider value={value}>{children}</PendingContext.Provider>;
}
