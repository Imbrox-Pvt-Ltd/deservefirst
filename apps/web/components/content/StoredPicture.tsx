'use client';

/**
 * Web · components/content/StoredPicture.tsx
 * A picture a record names, or a sentence when it can no longer be shown.
 *
 * The file may have been deleted since. Readers see nothing in its place, so
 * the writer is told, and the record keeps naming it until they change that.
 * A list leaves the place empty, as it does for a record without a picture.
 * Layer: web.
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { Text, useTranslate } from '@deservefirst/ui';

export function StoredPicture({ src, alt, style, small = false }: {
  readonly src: string;
  readonly alt: string;
  readonly style?: CSSProperties;
  /** In a list there is no room for the sentence, so nothing is drawn at all. */
  readonly small?: boolean;
}) {
  const t = useTranslate();
  const [missing, setMissing] = useState<string | null>(null);
  const picture = useRef<HTMLImageElement>(null);

  // It may have failed before this screen was listening.
  useEffect(() => {
    if (!picture.current?.complete || picture.current.naturalWidth > 0) return;
    if (!small) return setMissing(src);
    // One that waits to be scrolled to may call itself complete, so it is asked for once more.
    const again = new Image();
    again.onerror = () => setMissing(src);
    again.src = src;
    return () => { again.onerror = null; };
  }, [src, small]);

  if (missing === src) {
    if (small) return null;
    const words = `${t('richtext.image.missing')} ${t('richtext.image.missing.readers')}`;
    return (
      <div role="status" data-missing-picture style={{ padding: 16, border: '1px dashed currentColor', borderRadius: 8 }}>
        <Text as="p" variant="bodySm">{words}</Text>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={picture} src={src} alt={alt} loading={small ? 'lazy' : undefined} style={style} onError={() => setMissing(src)} data-featured-image={small ? undefined : ''} />
  );
}
