'use client';

/**
 * Web · components/ThemePicture.tsx
 * What the home page looks like in a theme: the page itself, drawn small.
 *
 * A picture would have to be made and kept up to date. This one is the page as
 * it is now. It is only looked at: nothing in it can be reached or pressed, and
 * what it shows is said beside it, so a screen reader is not told of it.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import { themePreviewLink } from '../app/actions/theme-library';

/** The window the page believes it is in: a desk, or a phone where the picture is that narrow. */
const DESK = 1280;
const PHONE = 390;
const NARROW = 480;

/** Fills the place it stands in, whose class gives it a size. */
export function ThemePicture({ themeId }: { readonly themeId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let here = true;
    // Without an answer the frame stays empty; the theme is named on it.
    themePreviewLink(themeId).then(
      (result) => here && result.ok && result.data && setUrl(result.data.url),
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [themeId]);
  useEffect(() => {
    if (!place.current || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    watch.observe(place.current);
    return () => watch.disconnect();
  }, []);
  const page = box.width < NARROW ? PHONE : DESK;
  const scale = box.width / page;
  return (
    <div ref={place} aria-hidden="true" className="df-theme__picture">
      {url && scale > 0 ? (
        <iframe
          src={url}
          title=""
          tabIndex={-1}
          inert
          scrolling="no"
          sandbox="allow-scripts allow-same-origin"
          style={{
            width: page,
            height: box.height / scale,
            border: 0,
            pointerEvents: 'none',
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
          }}
        />
      ) : null}
    </div>
  );
}
