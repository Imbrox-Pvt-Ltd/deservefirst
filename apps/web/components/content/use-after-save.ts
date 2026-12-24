'use client';

/**
 * Web · components/content/use-after-save.ts
 * What a save changes on the screen besides the form: versions, history, link.
 *
 * Only that is read again. Drawing the route a second time would read a dozen
 * things that did not change, and would replace the form with an error page if
 * any of it failed. A failure here is a message; the form is not involved.
 * Layer: web.
 */

import { useRef, useState } from 'react';

import { readAfterSave, type AfterSave } from '../../app/actions/content-admin';
import type { ContentResult } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import type { Part } from '../../lib/part-read';

export interface OutOfDate {
  readonly refusal: ContentResult<never>;
  readonly again: () => void;
}

/** `unread`: what could not be read when the screen was drawn. */
export function useAfterSave(
  kind: 'pages' | 'blog_posts' | 'metaobjects',
  initial: AfterSave,
  unread: readonly Part[] = [],
) {
  const [shown, setShown] = useState(initial);
  const [missing, setMissing] = useState(unread);
  const [outOfDate, setOutOfDate] = useState<OutOfDate | null>(null);
  const turn = useRef(0);

  const take = (data: AfterSave) => {
    setShown((current) => ({ ...current, ...data }));
    setMissing((parts) => parts.filter((part) => !(part in data)));
  };

  /** `link`: whether the public address may have changed. */
  const refresh = async (id: string, link: boolean): Promise<void> => {
    // Only the newest question may answer; an earlier save's is out of date.
    const mine = ++turn.current;
    const result = await attempt(() => readAfterSave(kind, id, link));
    if (mine !== turn.current) return;
    if (result.ok && result.data) {
      take(result.data);
      return setOutOfDate(null);
    }
    setOutOfDate({ refusal: { ...result, data: undefined }, again: () => void refresh(id, link) });
  };

  return {
    shown,
    outOfDate,
    refresh,
    missing,
    take,
    /** Hidden now, so there is nowhere to look at it. */
    dropLink: () => setShown((current) => ({ ...current, previewUrl: null })),
  };
}
