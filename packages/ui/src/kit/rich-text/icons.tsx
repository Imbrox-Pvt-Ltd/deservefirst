/**
 * UI · kit/rich-text/icons.tsx
 * The editor toolbar's glyphs, drawn here on the kit's 20-unit grid.
 *
 * Stroked rather than filled: at this size a filled alignment or list glyph
 * closes up into a block. Decorative only, because every button carries its name.
 * Layer: ui.
 */

import type { ReactElement } from 'react';

const PATHS = {
  bold: 'M6 4h5a3 3 0 0 1 0 6H6zM6 10h6a3 3 0 0 1 0 6H6z',
  italic: 'M9 4h5M6 16h5M12 4 8 16',
  underline: 'M6 4v5a4 4 0 0 0 8 0V4M5 17h10',
  color: 'M5 14 10 4l5 10M7 10.5h6M4 17.5h12',
  left: 'M4 5h12M4 9h7M4 13h12M4 17h7',
  center: 'M4 5h12M6.5 9h7M4 13h12M6.5 17h7',
  right: 'M4 5h12M9 9h7M4 13h12M9 17h7',
  justify: 'M4 5h12M4 9h12M4 13h12M4 17h12',
  ul: 'M8 5h9M8 10h9M8 15h9M4 5h.01M4 10h.01M4 15h.01',
  ol: 'M9 5h8M9 10h8M9 15h8M3.5 4 5 3.2V7M3.3 13h2.2l-2.2 3.5h2.4',
  indent: 'M4 4h12M10 8h6M10 12h6M4 16h12M4 8l3 2-3 2',
  outdent: 'M4 4h12M10 8h6M10 12h6M4 16h12M7 8l-3 2 3 2',
  quote: 'M4 6h4v4c0 2-1 3.5-3 4M11 6h4v4c0 2-1 3.5-3 4',
  link: 'M8.5 11.5a3 3 0 0 0 4.3 0l2.4-2.4a3 3 0 0 0-4.3-4.3L10 5.7M11.5 8.5a3 3 0 0 0-4.3 0l-2.4 2.4a3 3 0 0 0 4.3 4.3l.9-.9',
  image: 'M3.5 4.5h13v11h-13zM3.5 13l3.5-3.5 3 3 2-2 4.5 4M12.5 8h.01',
  video: 'M3.5 5h13v10h-13zM8.5 7.7v4.6l4-2.3z',
  table: 'M3.5 4.5h13v11h-13zM3.5 8.2h13M3.5 11.8h13M8 4.5v11',
  clear: 'M5 4h9M9.5 4 8 11M3.5 16.5h6M12.5 12.5l4 4M16.5 12.5l-4 4',
  undo: 'M7 4 3.5 7.5 7 11M4 7.5h7.5a4 4 0 0 1 0 8H8',
  redo: 'M13 4l3.5 3.5L13 11M16 7.5H8.5a4 4 0 0 0 0 8H12',
  source: 'M7 6l-4 4 4 4M13 6l4 4-4 4',
} as const;

export type RichTextIconName = keyof typeof PATHS;

export function RichTextIcon({ name }: { readonly name: RichTextIconName }): ReactElement {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d={PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
