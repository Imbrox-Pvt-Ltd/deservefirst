/**
 * Web · components/theme-editor/glyphs.tsx
 * The editor's own small icons. Drawn here because the shared set is the
 * navigation's, and these are tools rather than places.
 * Layer: web.
 */

const PATHS = {
  up: 'M10 15V5M5.5 9.5 10 5l4.5 4.5',
  down: 'M10 5v10M5.5 10.5 10 15l4.5-4.5',
  undo: 'M7 5 3.5 8.5 7 12M4 8.5h7.5a4 4 0 0 1 0 8H9',
  redo: 'M13 5l3.5 3.5L13 12M16 8.5H8.5a4 4 0 0 0 0 8H11',
  desktop: 'M3 4.5h14v9H3zM7.5 16.5h5M10 13.5v3',
  mobile: 'M6.5 3h7v14h-7zM9.2 14.8h1.6',
  shown: 'M2.5 10S5.2 5.5 10 5.5 17.5 10 17.5 10 14.8 14.5 10 14.5 2.5 10 2.5 10zM10 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  hidden: 'M3.5 3.5l13 13M8 5.7a7.6 7.6 0 0 1 2-.2c4.8 0 7.5 4.5 7.5 4.5a13 13 0 0 1-2.2 2.6M5 7.2A12.6 12.6 0 0 0 2.500 10S5.2 14.500 10 14.500c1 0 1.9-.2 2.7-.5',
  more: 'M5 10h.01M10 10h.01M15 10h.01',
  add: 'M10 4.500v11M4.500 10h11',
  open: 'M5 7.500l5 5 5-5',
  closed: 'M7.500 5l5 5-5 5',
  bin: 'M4 6h12M8 6V4h4v2M5.500 6l.7 10h7.6l.7-10M8.500 9v4.500M11.500 9v4.500',
  grip: 'M8 5h.01M12 5h.01M8 10h.01M12 10h.01M8 15h.01M12 15h.01',
  sections: 'M3.500 4h13v4h-13zM3.500 12h13v4h-13z',
  settings: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4',
  inspector: 'M4 4h12v5M4 4v12h5M10.500 10.500l6 2.200-2.600 1.200-1.200 2.600z',
  exit: 'M11 4H4v12h7M8.500 10H17M14 7l3 3-3 3',
  close: 'M5.500 5.500l9 9M14.500 5.500l-9 9',
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name }: { readonly name: GlyphName }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' || name === 'grip' ? 2.6 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none' }}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
