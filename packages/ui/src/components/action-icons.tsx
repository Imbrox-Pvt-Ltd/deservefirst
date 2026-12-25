/**
 * UI · components/action-icons.tsx
 * Glyphs for actions: what a button does, not where a row leads.
 *
 * Always drawn as strokes on the same 20-unit grid as the rails'. Our own
 * drawings, like the rest of the set.
 * Layer: ui.
 */

import type { ReactElement } from 'react';

export type ActionIconName =
  | 'code' | 'arrow-left' | 'arrow-up' | 'arrow-down' | 'chevron-left' | 'chevron-up' | 'chevron-down' | 'chevron-select' | 'more' | 'close' | 'check'
  | 'edit' | 'delete' | 'duplicate' | 'link' | 'download' | 'upload' | 'replace' | 'external' | 'refresh'
  | 'drag' | 'pin' | 'pin-filled' | 'calendar' | 'filter' | 'sort' | 'plus' | 'menu' | 'sidebar'
  | 'info' | 'warning' | 'error' | 'success' | 'message' | 'image' | 'folder' | 'user' | 'clock' | 'hide' | 'columns'
  | 'calendar-clock' | 'plus-circle' | 'copy' | 'text' | 'page';

export const ACTIONS: Record<ActionIconName, ReactElement> = {
  code: <path d="m6.6 6-4 4 4 4M13.4 6l4 4-4 4M11.4 4.4 8.6 15.6" />,
  'arrow-left': <path d="M16 10H4.5M9 5l-5 5 5 5" />,
  'arrow-up': <path d="M10 16V4.5M5 9l5-5 5 5" />,
  'arrow-down': <path d="M10 4v11.5M5 11l5 5 5-5" />,
  'chevron-left': <path d="m12 5-5 5 5 5" />,
  'chevron-up': <path d="m5 12 5-5 5 5" />,
  'chevron-down': <path d="m5 8 5 5 5-5" />,
  'chevron-select': <path d="m6.5 8 3.5-3.5L13.5 8m-7 4 3.5 3.5 3.5-3.5" />,
  more: <path strokeWidth="2.4" d="M4.5 10v.01M10 10v.01M15.5 10v.01" />,
  close: <path d="m5 5 10 10M15 5 5 15" />,
  check: <path d="m4.5 10.5 3.7 3.7 7.3-8" />,
  edit: <path d="m4 16 .7-3.2 8.5-8.5a1.7 1.7 0 0 1 2.5 2.5l-8.5 8.5L4 16Zm7.8-10.3 2.5 2.5" />,
  delete: <path d="M3.8 5.8h12.4M8 5.8V4.3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5m-6.7 0 .6 9.3a1.6 1.6 0 0 0 1.6 1.5h5a1.6 1.6 0 0 0 1.6-1.5l.6-9.3M8.5 9v4.5m3-4.5v4.5" />,
  duplicate: <path d="M8.3 6.7h6.9a1.5 1.5 0 0 1 1.5 1.5v6.9a1.5 1.5 0 0 1-1.5 1.5H8.3a1.5 1.5 0 0 1-1.5-1.5V8.2a1.5 1.5 0 0 1 1.5-1.5ZM4.5 13.2a1.2 1.2 0 0 1-1.2-1.2V4.8a1.5 1.5 0 0 1 1.5-1.5H12a1.2 1.2 0 0 1 1.2 1.2" />,
  link: <path d="M8.3 11.7a2.9 2.9 0 0 0 4.1 0l2.9-2.9a2.9 2.9 0 0 0-4.1-4.1l-.9.9m1.4 2.7a2.9 2.9 0 0 0-4.1 0l-2.9 2.9a2.9 2.9 0 0 0 4.1 4.1l.9-.9" />,
  download: <path d="M10 3.5v9M6.3 9 10 12.7 13.7 9M4 16.5h12" />,
  upload: <path d="M10 12.5v-9M6.3 7 10 3.3 13.7 7M4 16.5h12" />,
  replace: <path d="M4 8.5h11.5M12.5 5.3l3.2 3.2M16 11.5H4.5m3 3.2-3.2-3.2" />,
  external: <path d="M11.5 3.8h4.7v4.7M16 4l-7 7M8 5H5.5A1.7 1.7 0 0 0 3.8 6.7v7.8a1.7 1.7 0 0 0 1.7 1.7h7.8a1.7 1.7 0 0 0 1.7-1.7V12" />,
  refresh: <path d="M16.3 9a6.4 6.4 0 0 0-11.4-2.8L3.7 7.7m0-3.7v3.7h3.7M3.7 11a6.4 6.4 0 0 0 11.4 2.8l1.2-1.5m0 3.7v-3.7h-3.7" />,
  drag: <path strokeWidth="2.2" d="M7.5 5v.01M12.5 5v.01M7.5 10v.01M12.5 10v.01M7.5 15v.01M12.5 15v.01" />,
  pin: <path d="M7 3.5h6l-.6 5 2.3 2.7H5.3l2.3-2.7-.6-5ZM10 11.2v5.3" />,
  'pin-filled': <path fill="currentColor" d="M7 3.5h6l-.6 5 2.3 2.7H5.3l2.3-2.7-.6-5ZM10 11.2v5.3" />,
  calendar: <path d="M5 4.7h10a1.7 1.7 0 0 1 1.7 1.7V15a1.7 1.7 0 0 1-1.7 1.7H5A1.7 1.7 0 0 1 3.3 15V6.4A1.7 1.7 0 0 1 5 4.7Zm-1.7 4h13.4M6.8 3v3m6.4-3v3" />,
  filter: <path d="M3.5 5.5h13M6 10h8m-5.5 4.5h3" />,
  sort: <path d="M6.5 4v12M3.5 13l3 3 3-3m4 3V4m-3 3 3-3 3 3" />,
  plus: <path d="M10 4.5v11M4.5 10h11" />,
  menu: <path d="M3.5 5.5h13M3.5 10h13m-13 4.5h13" />,
  columns: <path d="M5.2 3.5h9.6a1.7 1.7 0 0 1 1.7 1.7v9.6a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7V5.2a1.7 1.7 0 0 1 1.7-1.7Zm2.7 0v13m4.2-13v13" />,
  sidebar: <path d="M5 3.5h10A1.7 1.7 0 0 1 16.7 5.2v9.6a1.7 1.7 0 0 1-1.7 1.7H5a1.7 1.7 0 0 1-1.7-1.7V5.2A1.7 1.7 0 0 1 5 3.5Zm2.2 3v7" />,
  info: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-7-.7v4M10 6.7v.01" />,
  warning: <path d="M8.7 4 2.9 14.2A1.5 1.5 0 0 0 4.2 16.5h11.6a1.5 1.5 0 0 0 1.3-2.3L11.3 4a1.5 1.5 0 0 0-2.6 0ZM10 7.8v3.5m0 2.5v.01" />,
  error: <path d="M7.2 3.2h5.6l4 4v5.6l-4 4H7.2l-4-4V7.2l4-4ZM10 6.5v4.2m0 2.7v.01" />,
  success: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-10 .3 2.1 2.1 4-4.5" />,
  message: <path d="M4.7 4.3h10.6a1.7 1.7 0 0 1 1.7 1.7v8a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 14V6a1.7 1.7 0 0 1 1.7-1.7ZM3.4 5.8 10 10.5l6.6-4.7" />,
  image: <path d="M5 3.5h10A1.5 1.5 0 0 1 16.5 5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V5A1.5 1.5 0 0 1 5 3.5Zm-1.3 9.7 3-3a1 1 0 0 1 1.4 0l5.6 5.8M12.7 7.3v.01" />,
  folder: <path d="M3.3 6V5A1.5 1.5 0 0 1 4.8 3.5h2.7a1.5 1.5 0 0 1 1.2.6l.9 1.2h5.6a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5H4.8A1.5 1.5 0 0 1 3.3 15V6Z" />,
  user: <path d="M12.9 6.4a2.9 2.9 0 1 1-5.8 0 2.9 2.9 0 0 1 5.8 0ZM4.3 16.5c0-2.8 2.5-4.5 5.7-4.5s5.7 1.7 5.7 4.5" />,
  clock: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-7-4v4.3l2.7 1.6" />,
  'calendar-clock': <path d="M8.5 15.7H5A1.7 1.7 0 0 1 3.3 14V6.2A1.7 1.7 0 0 1 5 4.5h9a1.7 1.7 0 0 1 1.7 1.7v1.6M3.3 8.2h6.2M6.5 3v2.6m6-2.6v2.6M17.2 13.7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm-3.5-1.6v1.8l1.1.7" />,
  'plus-circle': <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-7-3.2v6.4M6.8 10h6.4" />,
  page: <path d="M11 3.3H6.3a1.5 1.5 0 0 0-1.5 1.5v10.4a1.5 1.5 0 0 0 1.5 1.5h7.4a1.5 1.5 0 0 0 1.5-1.5V7.5L11 3.3Zm0 0v4.2h4.2" />,
  text: <path d="m5.3 15.5 4.7-11 4.7 11M7 11.7h6" />,
  copy: <path d="M7.5 4.5H6a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 6 16.5h8a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 14 4.5h-1.5M8.7 3.2h2.6a1.2 1.2 0 0 1 1.2 1.2v.4A1.2 1.2 0 0 1 11.3 6H8.7a1.2 1.2 0 0 1-1.2-1.2v-.4a1.2 1.2 0 0 1 1.2-1.2Z" />,
  hide: <path d="M4 4l12 12M8.2 5.2A7.8 7.8 0 0 1 10 5c3.2 0 5.9 1.9 7.2 5a9 9 0 0 1-2 2.9M5.5 6.7A9 9 0 0 0 2.8 10c1.3 3.1 4 5 7.2 5a7.4 7.4 0 0 0 3.2-.7" />,
};
