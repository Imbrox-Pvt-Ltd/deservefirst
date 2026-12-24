/**
 * UI · kit/rich-text/missing-pictures.tsx
 * Says so, where a picture in the text can no longer be shown.
 *
 * A broken picture tells the writer nothing: the file may have been deleted, and
 * then readers see nothing in its place. It is drawn over by a style and not
 * changed in the text, so saving keeps it, and it is back if the file comes back.
 * Layer: ui.
 */

import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';

/** Only a file of this platform can have been deleted from Files. */
const OWN_FILE = /\/files\/[A-Za-z0-9_-]+\/files\/[0-9a-f-]{36}-/;

const escaped = (text: string) =>
  text.replace(/[&<>]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]!);

/** A drawing with the sentence in it, because a picture can only be replaced by a picture. */
export function missingPicture(sentences: readonly string[]): string {
  const lines = sentences.map((line, at) =>
    `<text x="280" y="${46 + at * 24}" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#444">${escaped(line)}</text>`);
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 110" width="560" height="110"><rect x="1" y="1" width="558" height="108" rx="8" fill="#f4f4f4" stroke="#999" stroke-dasharray="6 4"/>${lines.join('')}</svg>`,
  )}`;
}

/** What to draw beside the surface, and nothing while every picture is there. */
export function useMissingPictures(
  surface: RefObject<HTMLElement | null>,
  surfaceId: string,
  sentences: readonly [string, string],
): { readonly styles: string | null } {
  const [missing, setMissing] = useState<readonly string[]>([]);

  useLayoutEffect(() => {
    const root = surface.current;
    if (!root) return;
    const note = (node: EventTarget | null) => {
      const source = node instanceof HTMLImageElement ? node.getAttribute('src') : null;
      if (source && OWN_FILE.test(source)) setMissing((all) => (all.includes(source) ? all : [...all, source]));
    };
    const onError = (event: Event) => note(event.target);
    // An image tells nobody above it, except on the way down.
    root.addEventListener('error', onError, true);
    for (const picture of Array.from(root.querySelectorAll('img'))) {
      if (picture.complete && picture.naturalWidth === 0 && picture.getAttribute('src')) note(picture);
    }
    return () => root.removeEventListener('error', onError, true);
  }, [surface]);

  const [first, second] = sentences;
  const styles = useMemo(() => {
    if (missing.length === 0) return null;
    const pictures = missing.map((source) => `[id=${JSON.stringify(surfaceId)}] img[src=${JSON.stringify(source)}]`);
    return `${pictures.join(',')}{content:url("${missingPicture([first, second]).replace(/'/g, '%27')}");width:100%;max-width:560px;height:auto;}`;
  }, [missing, surfaceId, first, second]);
  return { styles };
}
