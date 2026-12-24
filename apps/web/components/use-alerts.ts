'use client';

/**
 * Web · components/use-alerts.ts
 * What waits in a store, as alerts, and which of them this device has seen.
 *
 * An alert is a count, not a record: "3 unread messages". So "read" is a number
 * too, and the alert is new again as soon as there are more than were seen.
 * Layer: web.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { storePaths } from '@deservefirst/contracts';
import { useTranslate, type FrameAlert } from '@deservefirst/ui';

export interface Waiting {
  readonly messages: number;
  readonly comments: number;
}

type Seen = Readonly<Partial<Record<keyof Waiting, number>>>;

const KINDS = ['messages', 'comments'] as const;
const keyFor = (handle: string) => `df.alerts.seen.${handle}`;

function readSeen(handle: string): Seen {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(keyFor(handle)) ?? '{}');
    return typeof kept === 'object' && kept !== null ? (kept as Seen) : {};
  } catch {
    return {};
  }
}

/** One that was dealt with lowers what was seen, or the next one would count as seen. */
export const stillSeen = (seen: Seen, waiting: Waiting): Seen =>
  Object.fromEntries(KINDS.map((kind) => [kind, Math.min(Number(seen[kind]) || 0, waiting[kind])]));

export function useAlerts(handle: string, waiting: Waiting) {
  const t = useTranslate();
  const { messages, comments } = waiting;
  // Everything counts as seen until this device has been asked: a badge that
  // shows for a moment and goes again is worse than one that comes late.
  const [seen, setSeen] = useState<Seen | null>(null);

  const keep = useCallback((next: Seen) => {
    setSeen(next);
    try {
      localStorage.setItem(keyFor(handle), JSON.stringify(next));
    } catch {
      // A private window forgets; the alerts are then new on the next visit.
    }
  }, [handle]);

  useEffect(() => keep(stillSeen(readSeen(handle), { messages, comments })), [handle, keep, messages, comments]);

  const alerts = useMemo((): readonly FrameAlert[] => {
    const say = (kind: (typeof KINDS)[number], count: number, path: string, icon: FrameAlert['icon']): FrameAlert => ({
      id: kind,
      title: t(count === 1 ? `alerts.${kind}.one` : `alerts.${kind}.many`, { count }),
      body: t(`alerts.${kind}.body`),
      path,
      icon,
      read: seen === null || count <= (seen[kind] ?? 0),
    });
    return [
      ...(comments > 0 ? [say('comments', comments, `${storePaths.comments(handle)}?savedViewId=pending`, 'content')] : []),
      ...(messages > 0 ? [say('messages', messages, `/store/${handle}/messages`, 'message')] : []),
    ];
  }, [t, seen, messages, comments, handle]);

  const markRead = useCallback(
    (ids: readonly string[]) =>
      keep({
        ...seen,
        ...Object.fromEntries(KINDS.filter((kind) => ids.includes(kind)).map((kind) => [kind, { messages, comments }[kind]])),
      }),
    [keep, seen, messages, comments],
  );

  return { alerts, markRead };
}
