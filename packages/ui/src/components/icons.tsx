/**
 * UI · components/icons.tsx
 * The admin chrome's glyph set. These are drawn here rather than pulled from the
 * design system's icon package because the shell needs a fixed, named set that
 * the navigation model can reference by string — a manifest declares
 * `icon: 'inventory'` and must not have to import a React component to do it.
 *
 * Filled 20×20 glyphs on a 20-unit grid, matching the weight of the captured
 * reference admin.
 * Layer: ui.
 */

import type { ReactElement } from 'react';

export type IconName =
  | 'home' | 'orders' | 'products' | 'customers' | 'growth' | 'discounts'
  | 'content' | 'markets' | 'finance' | 'analytics' | 'online-store' | 'agentic'
  | 'settings' | 'add' | 'search' | 'bell' | 'assistant' | 'view'
  | 'chevron-right' | 'inventory' | 'transfers' | 'purchase-orders'
  // The partner rail's own glyphs. Without these five, `isIconName` returned
  // false and Stores, Sales, Apps, Themes and Team each rendered a 20px hole
  // where the reference draws an icon — which is most of what made that rail
  // read as sparse beside the reference's.
  | 'store' | 'sales' | 'apps' | 'themes' | 'team';

const PATHS: Record<IconName, ReactElement> = {
  home: (
    <path d="M10 2.3 2.6 8.1a1 1 0 0 0-.35.78V16.5A1.5 1.5 0 0 0 3.75 18h3.5a.75.75 0 0 0 .75-.75V13.5a2 2 0 0 1 4 0v3.75c0 .41.34.75.75.75h3.5a1.5 1.5 0 0 0 1.5-1.5V8.88a1 1 0 0 0-.35-.78L10 2.3Z" />
  ),
  orders: (
    <path d="M4 3.5A1.5 1.5 0 0 0 2.5 5v10A1.5 1.5 0 0 0 4 16.5h12a1.5 1.5 0 0 0 1.5-1.5V5A1.5 1.5 0 0 0 16 3.5H4Zm0 1.5h12v6h-2.6a.75.75 0 0 0-.71.5 2.85 2.85 0 0 1-5.38 0 .75.75 0 0 0-.71-.5H4V5Z" />
  ),
  products: (
    <path d="M10.6 2.5H16A1.5 1.5 0 0 1 17.5 4v5.4a2 2 0 0 1-.59 1.42l-6.09 6.09a2 2 0 0 1-2.83 0l-4.9-4.9a2 2 0 0 1 0-2.83l6.09-6.09a2 2 0 0 1 1.42-.59Zm3.15 2.75a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z" />
  ),
  customers: (
    <path d="M10 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM4 15.25c0-2.35 2.69-4.25 6-4.25s6 1.9 6 4.25v.75a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 16v-.75Z" />
  ),
  growth: (
    <path d="M10 2a8 8 0 1 0 8 8 .75.75 0 0 0-.75-.75H10.75V2.75A.75.75 0 0 0 10 2Zm2.75 1.06a.75.75 0 0 0-1 .71v3.98c0 .41.34.75.75.75h3.98a.75.75 0 0 0 .71-1 6.02 6.02 0 0 0-4.44-4.44Z" />
  ),
  discounts: (
    <path d="M9.32 2.2a1 1 0 0 1 1.36 0l1.1 1a1 1 0 0 0 .77.26l1.48-.15a1 1 0 0 1 1.1.79l.3 1.45a1 1 0 0 0 .43.64l1.24.82a1 1 0 0 1 .3 1.34l-.76 1.28a1 1 0 0 0 0 1.02l.76 1.28a1 1 0 0 1-.3 1.34l-1.24.82a1 1 0 0 0-.43.64l-.3 1.45a1 1 0 0 1-1.1.79l-1.48-.15a1 1 0 0 0-.77.26l-1.1 1a1 1 0 0 1-1.36 0l-1.1-1a1 1 0 0 0-.77-.26l-1.48.15a1 1 0 0 1-1.1-.79l-.3-1.45a1 1 0 0 0-.43-.64l-1.24-.82a1 1 0 0 1-.3-1.34l.76-1.28a1 1 0 0 0 0-1.02L2.6 8.35a1 1 0 0 1 .3-1.34l1.24-.82a1 1 0 0 0 .43-.64l.3-1.45a1 1 0 0 1 1.1-.79l1.48.15a1 1 0 0 0 .77-.26l1.1-1ZM8.25 7a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm3.5 3.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm1.03-3.78a.75.75 0 0 0-1.06 0l-4.5 4.5a.75.75 0 1 0 1.06 1.06l4.5-4.5a.75.75 0 0 0 0-1.06Z" />
  ),
  content: (
    <path d="M3.5 4A1.5 1.5 0 0 1 5 2.5h10A1.5 1.5 0 0 1 16.5 4v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 12V4ZM5 12h10V9.9l-2.4-2.16a1 1 0 0 0-1.34 0L8.5 10.2 7.2 9.1a1 1 0 0 0-1.3 0L5 9.87V12Zm7.75-7a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5ZM3.25 16a.75.75 0 0 1 .75-.75h12a.75.75 0 0 1 0 1.5H4a.75.75 0 0 1-.75-.75Z" />
  ),
  markets: (
    <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM8.2 3.85A6.52 6.52 0 0 0 4.1 8.25h1.83c.2-1.62.66-3.07 1.3-4.16l.97-.24Zm3.6 0 .97.24c.64 1.09 1.1 2.54 1.3 4.16h1.83a6.52 6.52 0 0 0-4.1-4.4ZM10 3.9c.7.79 1.28 2.28 1.5 4.35h-3c.22-2.07.8-3.56 1.5-4.35ZM4.1 11.75h1.83c.2 1.62.66 3.07 1.3 4.16l-.97.24a6.52 6.52 0 0 1-2.16-4.4Zm3.4 0h5c-.22 2.07-.8 3.56-1.5 4.35-.7-.79-1.28-2.28-1.5-4.35h-2Z" />
  ),
  finance: (
    <path d="M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM10.75 5a.75.75 0 0 0-1.5 0v.58c-1.29.2-2.25 1.2-2.25 2.42 0 1.4 1.24 2.2 2.6 2.56l.4.1c1.2.31 1.5.63 1.5 1.09 0 .5-.53.98-1.5.98s-1.5-.48-1.5-.98a.75.75 0 0 0-1.5 0c0 1.22.96 2.22 2.25 2.42V15a.75.75 0 0 0 1.5 0v-.83c1.29-.2 2.25-1.2 2.25-2.42 0-1.4-1.24-2.2-2.6-2.56l-.4-.1c-1.2-.31-1.5-.63-1.5-1.09 0-.5.53-.98 1.5-.98s1.5.48 1.5.98a.75.75 0 0 0 1.5 0c0-1.22-.96-2.22-2.25-2.42V5Z" />
  ),
  analytics: (
    <path d="M4.75 11a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5a.75.75 0 0 1 .75-.75Zm5.25-7a.75.75 0 0 1 .75.75v11.5a.75.75 0 0 1-1.5 0V4.75A.75.75 0 0 1 10 4Zm5.25 3.5a.75.75 0 0 1 .75.75v8a.75.75 0 0 1-1.5 0v-8a.75.75 0 0 1 .75-.75Z" />
  ),
  'online-store': (
    <path d="M4 2.5h12A1.5 1.5 0 0 1 17.5 4v1.2a3.3 3.3 0 0 1-5.83 2.1A3.3 3.3 0 0 1 10 8.02a3.3 3.3 0 0 1-1.67-.72A3.3 3.3 0 0 1 2.5 5.2V4A1.5 1.5 0 0 1 4 2.5Zm-.5 6.9V16A1.5 1.5 0 0 0 5 17.5h10A1.5 1.5 0 0 0 16.5 16V9.4a4.8 4.8 0 0 1-3.33.35V16H6.83V9.75A4.8 4.8 0 0 1 3.5 9.4Z" />
  ),
  agentic: (
    <path d="M8.75 1.75a1.25 1.25 0 1 1 2.5 0v1h1.75A3.5 3.5 0 0 1 16.5 6.25v7A3.5 3.5 0 0 1 13 16.75H7a3.5 3.5 0 0 1-3.5-3.5v-7A3.5 3.5 0 0 1 7 2.75h1.75v-1ZM7.5 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM7 12.25a.75.75 0 0 0 0 1.5h6a.75.75 0 0 0 0-1.5H7Z" />
  ),
  inventory: (
    <path d="M3 5.2 10 2l7 3.2v2.05L10 10.4 3 7.25V5.2Zm0 3.9 6.25 2.8v6.1L3 15.2V9.1Zm14 0v6.1l-6.25 2.8v-6.1L17 9.1Z" />
  ),
  'purchase-orders': (
    <path d="M6 1.5A1.5 1.5 0 0 0 4.5 3v14a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5V6.62a1.5 1.5 0 0 0-.44-1.06l-3.62-3.62A1.5 1.5 0 0 0 10.38 1.5H6Zm1.25 8.25h5.5a.75.75 0 0 1 0 1.5h-5.5a.75.75 0 0 1 0-1.5Zm0 3h5.5a.75.75 0 0 1 0 1.5h-5.5a.75.75 0 0 1 0-1.5Z" />
  ),
  transfers: (
    <path d="M12.47 2.72a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 1 1-1.06-1.06l1.97-1.97H3.75a.75.75 0 0 1 0-1.5h10.69l-1.97-1.97a.75.75 0 0 1 0-1.06Zm-4.94 7.5a.75.75 0 0 1 0 1.06l-1.97 1.97h10.69a.75.75 0 0 1 0 1.5H5.56l1.97 1.97a.75.75 0 1 1-1.06 1.06l-3.25-3.25a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Z" />
  ),
  settings: (
    <path d="M8.7 2.2a1 1 0 0 1 .98-.8h.64a1 1 0 0 1 .98.8l.2 1.03a6.5 6.5 0 0 1 1.34.78l.99-.35a1 1 0 0 1 1.2.44l.32.55a1 1 0 0 1-.22 1.26l-.79.68a6.6 6.6 0 0 1 0 1.55l.79.68a1 1 0 0 1 .22 1.26l-.32.55a1 1 0 0 1-1.2.44l-.99-.35a6.5 6.5 0 0 1-1.34.78l-.2 1.03a1 1 0 0 1-.98.8h-.64a1 1 0 0 1-.98-.8l-.2-1.03a6.5 6.5 0 0 1-1.34-.78l-.99.35a1 1 0 0 1-1.2-.44l-.32-.55a1 1 0 0 1 .22-1.26l.79-.68a6.6 6.6 0 0 1 0-1.55l-.79-.68a1 1 0 0 1-.22-1.26l.32-.55a1 1 0 0 1 1.2-.44l.99.35a6.5 6.5 0 0 1 1.34-.78l.2-1.03ZM10 6.75a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" />
  ),
  add: (
    <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm.75 4.75a.75.75 0 0 0-1.5 0v2.5h-2.5a.75.75 0 0 0 0 1.5h2.5v2.5a.75.75 0 0 0 1.5 0v-2.5h2.5a.75.75 0 0 0 0-1.5h-2.5v-2.5Z" />
  ),
  search: (
    <path d="M8.75 2.5a6.25 6.25 0 1 0 3.7 11.29l3.28 3.28a.75.75 0 1 0 1.06-1.06l-3.28-3.28A6.25 6.25 0 0 0 8.75 2.5Zm0 1.5a4.75 4.75 0 1 1 0 9.5 4.75 4.75 0 0 1 0-9.5Z" />
  ),
  bell: (
    <path d="M10 2a5 5 0 0 0-5 5v2.76l-.9 2.02A1 1 0 0 0 5.01 13.2h9.98a1 1 0 0 0 .91-1.42l-.9-2.02V7a5 5 0 0 0-5-5Zm-2.1 12.7a2.15 2.15 0 0 0 4.2 0H7.9Z" />
  ),
  assistant: (
    <path d="M10 1.75a8.25 8.25 0 1 0 0 16.5 8.25 8.25 0 0 0 0-16.5ZM6.4 7.6a1.4 1.4 0 1 1 2.8 0 1.4 1.4 0 0 1-2.8 0Zm4.4 0a1.4 1.4 0 1 1 2.8 0 1.4 1.4 0 0 1-2.8 0Zm-4.2 4.53a.75.75 0 0 1 1.03-.26 4.6 4.6 0 0 0 4.74 0 .75.75 0 1 1 .77 1.29 6.1 6.1 0 0 1-6.28 0 .75.75 0 0 1-.26-1.03Z" />
  ),
  view: (
    <path d="M10 4.25c-3.6 0-6.63 2.2-7.86 5.3a1.25 1.25 0 0 0 0 .9C3.37 13.55 6.4 15.75 10 15.75s6.63-2.2 7.86-5.3a1.25 1.25 0 0 0 0-.9C16.63 6.45 13.6 4.25 10 4.25Zm0 2.5a3.25 3.25 0 1 1 0 6.5 3.25 3.25 0 0 1 0-6.5Zm0 1.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Z" />
  ),
  /** A shopfront: awning over a door. Stores, on the partner rail. */
  store: (
    <path d="M3.6 2.5h12.8a1 1 0 0 1 .95.68l1.1 3.3a.75.75 0 0 1-.71.99h-.24V16a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V7.47h-.24a.75.75 0 0 1-.71-.99l1.1-3.3a1 1 0 0 1 .95-.68ZM4 7.47V16h4v-3.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V16h4V7.47H4Z" />
  ),
  /** An arrow leaving a circle — a referral handed on. Sales. */
  sales: (
    <path d="M10 2a8 8 0 1 0 8 8 .75.75 0 0 0-1.5 0A6.5 6.5 0 1 1 10 3.5a.75.75 0 0 0 0-1.5Zm3.4 3.54a.75.75 0 0 0 0 1.06l.65.65H8.25a.75.75 0 0 0 0 1.5h5.8l-.65.65a.75.75 0 1 0 1.06 1.06l1.93-1.93a.75.75 0 0 0 0-1.06L14.46 5.54a.75.75 0 0 0-1.06 0Z" />
  ),
  /** Four tiles, one detached — an installed set you can add to. Apps. */
  apps: (
    <path d="M3.5 3.5A1.5 1.5 0 0 1 5 2h2.5A1.5 1.5 0 0 1 9 3.5V6a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 6V3.5Zm7.5 0A1.5 1.5 0 0 1 12.5 2H15a1.5 1.5 0 0 1 1.5 1.5V6A1.5 1.5 0 0 1 15 7.5h-2.5A1.5 1.5 0 0 1 11 6V3.5ZM3.5 14A1.5 1.5 0 0 1 5 12.5h2.5A1.5 1.5 0 0 1 9 14v2.5A1.5 1.5 0 0 1 7.5 18H5a1.5 1.5 0 0 1-1.5-1.5V14Zm10.25-1.5a.75.75 0 0 1 .75.75v1.25h1.25a.75.75 0 0 1 0 1.5H14.5v1.25a.75.75 0 0 1-1.5 0V16h-1.25a.75.75 0 0 1 0-1.5H13v-1.25a.75.75 0 0 1 .75-.75Z" />
  ),
  /** A layout: header band over two columns. Themes. */
  themes: (
    <path d="M4 2.5h12A1.5 1.5 0 0 1 17.5 4v12a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V4A1.5 1.5 0 0 1 4 2.5ZM4 4v2.5h12V4H4Zm0 4v8h4.25V8H4Zm5.75 0v8H16V8H9.75Z" />
  ),
  /** Two people, one behind the other. Team. */
  team: (
    <path d="M7.5 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM2 15.25C2 13.06 4.46 11.5 7.5 11.5s5.5 1.56 5.5 3.75v.25a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 2 15.5v-.25ZM13.75 4a2.5 2.5 0 0 0-1.03.22.75.75 0 0 0-.1 1.32 3.9 3.9 0 0 1 0 6.42.75.75 0 0 0 .1 1.32A2.5 2.5 0 0 0 13.75 4Zm1.06 8.9a.75.75 0 0 0-.5 1.34c.72.5 1.19 1.16 1.19 1.76v.5h1a1.5 1.5 0 0 0 1.5-1.5c0-1.02-1.32-1.85-3.19-2.1Z" />
  ),
  'chevron-right': (
    <path d="M7.72 4.72a.75.75 0 0 1 1.06 0l4.5 4.5a.75.75 0 0 1 0 1.06l-4.5 4.5a.75.75 0 1 1-1.06-1.06L11.69 10 7.72 6.03a.75.75 0 0 1 0-1.06Z" />
  ),
};

/**
 * The partner rail's glyphs, drawn as strokes rather than solids.
 *
 * The reference's admin rail is filled and its PARTNER rail is outline, and
 * the two do not read the same: eight solid shapes at 20px carry far more
 * weight than the reference's hairlines, which is what made our rail look
 * heavier and blockier beside it even once every row finally had an icon.
 *
 * Only the names the partner rail uses are here. Anything else falls back to
 * the filled set, so this cannot quietly change the store admin.
 */
const OUTLINE: Partial<Record<IconName, ReactElement>> = {
  home: <path d="M3.5 8.2 10 3.1l6.5 5.1v7.4a1.5 1.5 0 0 1-1.5 1.5h-3v-4.6h-4v4.6H5a1.5 1.5 0 0 1-1.5-1.5V8.2Z" />,
  store: <path d="M3.7 3.5h12.6l1.4 3.9H2.3l1.4-3.9ZM3.6 7.4v8.2a1.5 1.5 0 0 0 1.5 1.5h9.8a1.5 1.5 0 0 0 1.5-1.5V7.4M8 17.1v-4.2h4v4.2" />,
  sales: <path d="M17 10a7 7 0 1 1-3.6-6.1M11.6 7.3 15 7.6l.3-3.4" />,
  apps: <path d="M3.6 3.6h4.6v4.6H3.6V3.6Zm8.2 0h4.6v4.6h-4.6V3.6ZM3.6 11.8h4.6v4.6H3.6v-4.6Zm10.5 0v4.6m-2.3-2.3h4.6" />,
  themes: <path d="M3.6 4.1a.5.5 0 0 1 .5-.5h11.8a.5.5 0 0 1 .5.5v11.8a.5.5 0 0 1-.5.5H4.1a.5.5 0 0 1-.5-.5V4.1Zm0 3.2h12.8M8 7.3v9.1" />,
  finance: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM10 6v8m-2-5.8a1.8 1.8 0 0 1 1.8-1.6h1.4a1.6 1.6 0 0 1 0 3.2H9.6a1.6 1.6 0 0 0 0 3.2h1.6A1.8 1.8 0 0 0 13 11.4" />,
  team: <path d="M12.1 6.6a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Zm2.5 9.8v-1.3c0-2.2-2.3-3.9-5.1-3.9s-5.1 1.7-5.1 3.9v1.3m10.8-9.9a2 2 0 1 0 0-3.4m1.4 8.9h1.3v-1c0-1.3-1-2.4-2.5-2.8" />,
  settings: <path d="M10 12.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Zm6.1-1.2.1-1.4-.1-1.4-1.6-.4a4.9 4.9 0 0 0-.6-1.4l.9-1.4-2-2-1.4.9a4.9 4.9 0 0 0-1.4-.6L9.6 2.5 8.2 2.6l-.4 1.6a4.9 4.9 0 0 0-1.4.6l-1.4-.9-2 2 .9 1.4c-.3.4-.5.9-.6 1.4l-1.6.4v2.8l1.6.4c.1.5.3 1 .6 1.4l-.9 1.4 2 2 1.4-.9c.4.3.9.5 1.4.6l.4 1.6h2.8l.4-1.6c.5-.1 1-.3 1.4-.6l1.4.9 2-2-.9-1.4c.3-.4.5-.9.6-1.4l1.6-.4Z" />,
};

export function Icon({
  name,
  size = 20,
  outline = false,
}: {
  name: IconName;
  size?: number;
  /** Draws the stroked variant, which the partner rail uses. */
  outline?: boolean;
}): ReactElement {
  const stroked = outline ? OUTLINE[name] : undefined;

  if (stroked) {
    return (
      <svg
        className="df-icon"
        width={size}
        height={size}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {stroked}
      </svg>
    );
  }

  return _FilledIcon({ name, size });
}

function _FilledIcon({ name, size }: { name: IconName; size: number }): ReactElement {
  return (
    <svg
      className="df-icon"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="currentColor"
      // Several glyphs are an outer shape with a knocked-out interior (the ⊕ of
      // "Add", the cut-outs in the discount tag). Under the default non-zero
      // winding rule those interiors fill in and the icon renders as a blob.
      fillRule="evenodd"
      clipRule="evenodd"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** Whether a manifest-supplied icon name is one this set can draw. */
export function isIconName(value: string | undefined): value is IconName {
  return value !== undefined && value in PATHS;
}
