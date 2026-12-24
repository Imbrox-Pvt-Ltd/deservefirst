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

import { useEffect, useState } from 'react';

import { RADIUS, color } from '@deservefirst/ui';

import { themePreviewLink } from '../app/actions/theme-library';

const WIDTH = 200;
const HEIGHT = 125;
/** The window the page believes it is in. */
const PAGE_WIDTH = 1280;

export function ThemePicture({ themeId }: { readonly themeId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    // Without an answer the frame stays empty; the theme is named beside it.
    themePreviewLink(themeId).then(
      (result) => here && result.ok && result.data && setUrl(result.data.url),
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [themeId]);
  const scale = WIDTH / PAGE_WIDTH;
  return (
    <div
      aria-hidden="true"
      style={{
        flex: 'none',
        width: WIDTH,
        height: HEIGHT,
        overflow: 'hidden',
        borderRadius: RADIUS['200'],
        border: `1px solid ${color('border')}`,
        background: color('surfaceSecondary'),
      }}
    >
      {url ? (
        <iframe
          src={url}
          title=""
          tabIndex={-1}
          inert
          scrolling="no"
          sandbox="allow-scripts allow-same-origin"
          style={{
            width: PAGE_WIDTH,
            height: HEIGHT / scale,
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
