'use client';

/**
 * Web · components/ScreenArriving.tsx
 * The shape of the next screen, over the old one, while it is on its way.
 *
 * One for the whole admin. It waits a moment first, so a screen that is there
 * at once is simply there. It lies over the sheet of the frame and takes nothing
 * away: if the next screen never comes, the old one is still under it, with
 * whatever was typed. Not made with `loading.tsx`, which holds a finished
 * screen back for 300 ms and answers 200 for a page that does not exist.
 * Layer: web.
 */

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { SkeletonPage } from '@deservefirst/ui';

import { onScreenChange } from '../lib/screen-change';

const WAIT_MS = 200;
/** Longer than any screen takes. After that the old one is of more use. */
const GIVE_UP_MS = 10_000;
/** The frames with a sheet. Signing in has steps, not screens. */
const SHEET = '.df-main, .dfp-main';

type Place = { readonly top: number; readonly left: number; readonly width: number; readonly height: number };

export function ScreenArriving() {
  const pathname = usePathname();
  const [place, setPlace] = useState<Place | null>(null);

  useEffect(() => {
    setPlace(null);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const stop = () => {
      timers.splice(0).forEach(clearTimeout);
      setPlace(null);
    };
    const quiet = onScreenChange((leaving) => {
      if (!leaving) return stop();
      if (timers.length > 0) return;
      timers.push(
        setTimeout(() => {
          const sheet = document.querySelector(SHEET)?.getBoundingClientRect();
          if (sheet) setPlace({ top: sheet.top, left: sheet.left, width: sheet.width, height: sheet.height });
        }, WAIT_MS),
        setTimeout(stop, GIVE_UP_MS),
      );
    });
    return () => {
      quiet();
      timers.forEach(clearTimeout);
    };
  }, [pathname]);

  return place ? <div className="df-arriving" style={place}><SkeletonPage /></div> : null;
}
