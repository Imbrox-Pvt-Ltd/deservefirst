'use client';

/**
 * Web · components/platform/use-form-work.ts
 * Runs a form's save so that no failure can take the form away.
 *
 * An action that cannot reach the server rejects, and a rejection inside a
 * transition replaces the screen with an error page: everything typed in it is
 * gone. Here it becomes a sentence, said by a form that is still there.
 * Layer: web.
 */

import { useCallback, useRef, useTransition } from 'react';

import { useTranslate } from '@deservefirst/ui';

/** A redirect travels as an error too, and that one is for the router. */
const isRedirect = (error: unknown): boolean =>
  String((error as { digest?: unknown } | null)?.digest ?? '').startsWith('NEXT_');

export function useFormWork(
  onFailure: (sentence: string) => void,
): readonly [boolean, (work: () => Promise<void>) => void] {
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const failed = useRef(onFailure);
  failed.current = onFailure;

  const run = useCallback(
    (work: () => Promise<void>) =>
      startTransition(async () => {
        try {
          await work();
        } catch (error) {
          if (isRedirect(error)) throw error;
          // `fetch` rejects with a TypeError when nothing answered. Anything
          // else was an answer that is not ours, most often the sign-in page.
          failed.current(
            t(error instanceof TypeError ? 'cms.save.unreachable' : 'cms.save.unreadable'),
          );
        }
      }),
    [t],
  );

  return [pending, run];
}
