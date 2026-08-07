'use client';

/**
 * UI · progress/use-action.ts
 * Running one action, and saying so in the two places that matter.
 *
 * A control that starts work has two audiences. The person who pressed it
 * wants THAT control to show it is working — so the spinner belongs on the
 * button, not over the page. Anyone watching the window wants to know the
 * application is doing something at all — so a global indicator runs too.
 *
 * Both from one call site, because the alternative is remembering to do it
 * twice and getting it right once. The local flag is what a screen binds to
 * `loading`; the global counter is what the top bar reads.
 *
 * Deliberately NOT `useTransition`. A transition's pending flag covers
 * everything React re-renders as a result, which is how pressing one button
 * greys out an entire form. This is scoped to the caller.
 * Layer: ui.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { useGlobalPending } from './PendingProvider';

export interface ActionState<Args extends unknown[], Result> {
  /** Bind to the control's `loading`. True only while THIS action runs. */
  readonly pending: boolean;
  readonly run: (...args: Args) => Promise<Result | undefined>;
}

export function useAction<Args extends unknown[], Result>(
  action: (...args: Args) => Promise<Result>,
): ActionState<Args, Result> {
  const [pending, setPending] = useState(false);
  const { begin, end } = useGlobalPending();

  /**
   * Guards a state update after unmount. A screen that navigates away as its
   * own action resolves is the normal case here, not an edge one — signing in
   * does exactly that.
   */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * Held across renders so a second press cannot start a second run. State
   * alone is too slow: two clicks inside one render both read `pending` as
   * false, and the second submits a form that is already submitting.
   */
  const running = useRef(false);

  const run = useCallback(
    async (...args: Args): Promise<Result | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setPending(true);
      begin();

      try {
        return await action(...args);
      } finally {
        // `end` always runs, including when the action throws or the component
        // has gone — otherwise one failure leaves the global bar spinning for
        // the rest of the session.
        end();
        running.current = false;
        if (mounted.current) setPending(false);
      }
    },
    [action, begin, end],
  );

  return { pending, run };
}
