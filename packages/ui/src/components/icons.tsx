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

import { ACTIONS, type ActionIconName } from './action-icons';

export type IconName =
  | ActionIconName
  | 'home' | 'orders' | 'requests' | 'products' | 'customers' | 'growth' | 'discounts'
  | 'content' | 'markets' | 'finance' | 'analytics' | 'online-store' | 'agentic'
  | 'settings' | 'add' | 'search' | 'bell' | 'assistant' | 'view'
  | 'chevron-right' | 'inventory' | 'transfers' | 'purchase-orders'
  // The partner rail's own glyphs. Without these five, `isIconName` returned
  // false and Stores, Sales, Apps, Themes and Team each rendered a 20px hole
  // where the reference draws an icon — which is most of what made that rail
  // read as sparse beside the reference's.
  | 'store' | 'sales' | 'apps' | 'themes' | 'team'
  /**
   * The settings rail's own glyphs.
   *
   * Nineteen rows, and the reference draws an icon on every one. Five reuse a
   * glyph this set already had because the CONCEPT is identical — Markets is
   * markets, Apps is apps, Sales channels is sales, Users is team,
   * Notifications is the bell. The rest are drawn here rather than borrowed:
   * lending Payments the finance coin would say those two rows are the same
   * thing, and a rail where two icons match is a rail people misread.
   */
  | 'general' | 'plan' | 'billing' | 'payments' | 'checkout' | 'customer-accounts'
  | 'shipping' | 'taxes' | 'locations' | 'domains' | 'customer-events'
  | 'metafields' | 'languages' | 'privacy' | 'policies' | 'organization';

const PATHS: Record<Exclude<IconName, ActionIconName>, ReactElement> = {
  home: (
    <path d="M10 2.3 2.6 8.1a1 1 0 0 0-.35.78V16.5A1.5 1.5 0 0 0 3.75 18h3.5a.75.75 0 0 0 .75-.75V13.5a2 2 0 0 1 4 0v3.75c0 .41.34.75.75.75h3.5a1.5 1.5 0 0 0 1.5-1.5V8.88a1 1 0 0 0-.35-.78L10 2.3Z" />
  ),
  orders: (
    <path d="M4 3.5A1.5 1.5 0 0 0 2.5 5v10A1.5 1.5 0 0 0 4 16.5h12a1.5 1.5 0 0 0 1.5-1.5V5A1.5 1.5 0 0 0 16 3.5H4Zm0 1.5h12v6h-2.6a.75.75 0 0 0-.71.5 2.85 2.85 0 0 1-5.38 0 .75.75 0 0 0-.71-.5H4V5Z" />
  ),
  requests: (
    <path d="M5 2.5A1.5 1.5 0 0 0 3.5 4v12A1.5 1.5 0 0 0 5 17.5h10a1.5 1.5 0 0 0 1.5-1.5V4A1.5 1.5 0 0 0 15 2.5H5ZM7 6h6v1.5H7V6Zm0 3.3h6v1.5H7V9.3Zm0 3.2h3.5V14H7v-1.5Z" />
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
  /** A shop awning over a door. General — the store itself. */
  general: (
    <path d="M3.4 3.5h13.2a1 1 0 0 1 .95.68l.9 2.7a.75.75 0 0 1-.71.99H2.26a.75.75 0 0 1-.71-.99l.9-2.7a1 1 0 0 1 .95-.68Zm.35 5.87h12.5v6.13a1.5 1.5 0 0 1-1.5 1.5h-2.4v-3.6a1.5 1.5 0 0 0-1.5-1.5H8.55a1.5 1.5 0 0 0-1.5 1.5V17h-2.4a1.5 1.5 0 0 1-1.5-1.5V9.37h.6Z" />
  ),
  /** A card with a torn edge — a plan, billed on a cycle. */
  plan: (
    <path d="M4 3.5h12A1.5 1.5 0 0 1 17.5 5v8.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 4 3.5Zm1.25 3a.75.75 0 0 0 0 1.5h6a.75.75 0 0 0 0-1.5h-6Zm0 3.25a.75.75 0 0 0 0 1.5h3.5a.75.75 0 0 0 0-1.5h-3.5Zm-2 6.75a.75.75 0 0 1 .75-.75h12a.75.75 0 0 1 0 1.5H4a.75.75 0 0 1-.75-.75Z" />
  ),
  /** A banknote. Billing — what you are charged. */
  billing: (
    <path d="M2.5 5.5A1.5 1.5 0 0 1 4 4h12a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9ZM10 7.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5ZM4.75 6.5a.75.75 0 0 0 0 1.5h.5a.75.75 0 0 0 0-1.5h-.5Zm10 5.5a.75.75 0 0 0 0 1.5h.5a.75.75 0 0 0 0-1.5h-.5Z" />
  ),
  /** A card with a magnetic stripe. Payments — how money arrives. */
  payments: (
    <path d="M2.5 6A1.5 1.5 0 0 1 4 4.5h12A1.5 1.5 0 0 1 17.5 6v.75h-15V6Zm0 2.75h15V14a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 14V8.75Zm2 3a.75.75 0 0 0 0 1.5h3a.75.75 0 0 0 0-1.5h-3Z" />
  ),
  /** A trolley. Checkout — the last step a customer takes. */
  checkout: (
    <path d="M2.25 3.5a.75.75 0 0 0 0 1.5h1.1l1.9 7.16A1.5 1.5 0 0 0 6.7 13.3h7.2a1.5 1.5 0 0 0 1.45-1.11l1.4-5.2A.75.75 0 0 0 16.02 6H5.6l-.42-1.6a1.5 1.5 0 0 0-1.45-1.1h-1.5ZM7 14.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm6.5 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z" />
  ),
  /** A person on a card. Customer accounts — a login, not a person. */
  'customer-accounts': (
    <path d="M3 4.5h14A1.5 1.5 0 0 1 18.5 6v8a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 14V6A1.5 1.5 0 0 1 3 4.5Zm4.25 2.75a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM3.6 14c0-1.4 1.63-2.5 3.65-2.5s3.65 1.1 3.65 2.5H3.6Zm9.65-6a.75.75 0 0 0 0 1.5h2.5a.75.75 0 0 0 0-1.5h-2.5Zm0 3a.75.75 0 0 0 0 1.5h2.5a.75.75 0 0 0 0-1.5h-2.5Z" />
  ),
  /** A box van. Shipping and delivery. */
  shipping: (
    <path d="M1.5 5.5A1.5 1.5 0 0 1 3 4h7a1.5 1.5 0 0 1 1.5 1.5v1.25h2.4a1.5 1.5 0 0 1 1.28.71l1.6 2.6a1.5 1.5 0 0 1 .22.79v2.4a1.5 1.5 0 0 1-1.5 1.5h-.6a2.25 2.25 0 0 0-4.4 0h-1.7a2.25 2.25 0 0 0-4.4 0H3A1.5 1.5 0 0 1 1.5 13.5v-8Zm10 2.75v2.25h4.1l-1.38-2.25H11.5ZM5.5 13.75a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm8.1 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z" />
  ),
  /** A percentage. Taxes and duties. */
  taxes: (
    <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM7.25 5.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Zm5.5 5.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Zm.78-5.28a.75.75 0 0 0-1.06 0l-7 7a.75.75 0 1 0 1.06 1.06l7-7a.75.75 0 0 0 0-1.06Z" />
  ),
  /** A map pin. Locations — where stock physically is. */
  locations: (
    <path d="M10 2a6 6 0 0 0-6 6c0 4.2 5.2 9.4 5.42 9.62a.82.82 0 0 0 1.16 0C10.8 17.4 16 12.2 16 8a6 6 0 0 0-6-6Zm0 3.75A2.25 2.25 0 1 1 10 10.25a2.25 2.25 0 0 1 0-4.5Z" />
  ),
  /** Two links of a chain. Domains — an address that points somewhere. */
  domains: (
    <path d="M8.4 11.6a.75.75 0 0 1 0-1.06l2.14-2.14a.75.75 0 0 1 1.06 1.06L9.46 11.6a.75.75 0 0 1-1.06 0Zm-1.68 4.3a3.4 3.4 0 0 1-2.4-5.8l2.05-2.06a.75.75 0 1 1 1.06 1.06L5.38 11.2a1.9 1.9 0 0 0 2.68 2.68l2.06-2.05a.75.75 0 1 1 1.06 1.06L9.12 14.9a3.4 3.4 0 0 1-2.4 1Zm8.96-6.7-2.05 2.06a.75.75 0 1 1-1.06-1.06l2.05-2.06a1.9 1.9 0 0 0-2.68-2.68L9.88 7.5a.75.75 0 0 1-1.06-1.06l2.06-2.05a3.4 3.4 0 1 1 4.8 4.8Z" />
  ),
  /** A pulse in a frame. Customer events — what happens on the storefront. */
  'customer-events': (
    <path d="M4 3.5h12A1.5 1.5 0 0 1 17.5 5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V5A1.5 1.5 0 0 1 4 3.5Zm1.25 7a.75.75 0 0 0 0 1.5h1.6l1.1 2.2a.75.75 0 0 0 1.36-.05l2.05-5.13 1.03 2.57a.75.75 0 0 0 .7.47h1.76a.75.75 0 0 0 0-1.5h-1.25l-1.55-3.9a.75.75 0 0 0-1.4.02l-2.05 5.14-.63-1.27a.75.75 0 0 0-.67-.42H5.25Z" />
  ),
  /** Stacked discs. Metafields and metaobjects — structure you define. */
  metafields: (
    <path d="M10 2.5c-3.6 0-6.5 1.12-6.5 2.5S6.4 7.5 10 7.5s6.5-1.12 6.5-2.5S13.6 2.5 10 2.5ZM3.5 7.6V10c0 1.38 2.9 2.5 6.5 2.5s6.5-1.12 6.5-2.5V7.6c-1.4.96-3.9 1.4-6.5 1.4s-5.1-.44-6.5-1.4Zm0 5V15c0 1.38 2.9 2.5 6.5 2.5s6.5-1.12 6.5-2.5v-2.4c-1.4.96-3.9 1.4-6.5 1.4s-5.1-.44-6.5-1.4Z" />
  ),
  /** Two speech bubbles. Languages — the same thing said twice. */
  languages: (
    <path d="M3 3.5h8A1.5 1.5 0 0 1 12.5 5v4A1.5 1.5 0 0 1 11 10.5H7.9l-2.65 2.2A.6.6 0 0 1 4.3 12.2V10.5H3A1.5 1.5 0 0 1 1.5 9V5A1.5 1.5 0 0 1 3 3.5Zm11 3h3A1.5 1.5 0 0 1 18.5 8v4a1.5 1.5 0 0 1-1.5 1.5h-.8v1.7a.6.6 0 0 1-.98.47l-2.62-2.17H10.5A1.5 1.5 0 0 1 9 12v-.06h2A3 3 0 0 0 14 9V6.5Z" />
  ),
  /** A padlock. Customer privacy. */
  privacy: (
    <path d="M10 2a3.75 3.75 0 0 0-3.75 3.75V8H6A1.5 1.5 0 0 0 4.5 9.5v6A1.5 1.5 0 0 0 6 17h8a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 14 8h-.25V5.75A3.75 3.75 0 0 0 10 2Zm2.25 6h-4.5V5.75a2.25 2.25 0 0 1 4.5 0V8ZM10 11a1.25 1.25 0 0 1 .75 2.25v1a.75.75 0 0 1-1.5 0v-1A1.25 1.25 0 0 1 10 11Z" />
  ),
  /** A page with a seal. Policies — the legal ones. */
  policies: (
    <path d="M5 2.5h6.1a1.5 1.5 0 0 1 1.06.44l3.4 3.4a1.5 1.5 0 0 1 .44 1.06V15a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V4A1.5 1.5 0 0 1 5 2.5Zm6.25 1.9V7h2.6l-2.6-2.6ZM6.25 8.5a.75.75 0 0 0 0 1.5h4.5a.75.75 0 0 0 0-1.5h-4.5Zm0 3a.75.75 0 0 0 0 1.5h7.5a.75.75 0 0 0 0-1.5h-7.5Z" />
  ),
  /** An office block. Organization — above the store. */
  organization: (
    <path d="M3.5 4A1.5 1.5 0 0 1 5 2.5h5A1.5 1.5 0 0 1 11.5 4v3.5H15A1.5 1.5 0 0 1 16.5 9v6.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V4Zm2.25 1a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Zm0 3a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Zm0 3a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Zm3 0a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Zm0-3a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Zm4.75 2.5a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Zm0 3a.75.75 0 0 0 0 1.5h1a.75.75 0 0 0 0-1.5h-1Z" />
  ),
  'chevron-right': (
    <path d="M7.72 4.72a.75.75 0 0 1 1.06 0l4.5 4.5a.75.75 0 0 1 0 1.06l-4.5 4.5a.75.75 0 1 1-1.06-1.06L11.69 10 7.72 6.03a.75.75 0 0 1 0-1.06Z" />
  ),
};

/**
 * The rails' glyphs, drawn as strokes rather than solids: both the store's side
 * navigation and the partner's are hairlines, and a solid shape among them
 * reads as the selected one. A name without a stroke falls back to the solid.
 */
const OUTLINE: Partial<Record<IconName, ReactElement>> = {
  ...ACTIONS,
  orders: <path d="M3.4 11.2h3.2a1 1 0 0 1 .9.6 2.8 2.8 0 0 0 5 0 1 1 0 0 1 .9-.6h3.2M5.3 3.6h9.4a1 1 0 0 1 .9.7l1.4 6.5v3.7a1.9 1.9 0 0 1-1.9 1.9H4.9A1.9 1.9 0 0 1 3 14.5v-3.7l1.4-6.5a1 1 0 0 1 .9-.7Z" />,
  requests: <path d="M5.3 3.2h9.4a1.3 1.3 0 0 1 1.3 1.3v11a1.3 1.3 0 0 1-1.3 1.3H5.3A1.3 1.3 0 0 1 4 15.5v-11a1.3 1.3 0 0 1 1.3-1.3ZM7 7h6M7 10h6M7 13h3.2" />,
  products: <path d="M11 3.3h4a1.7 1.7 0 0 1 1.7 1.7v4a1.7 1.7 0 0 1-.5 1.2l-5.7 5.7a1.7 1.7 0 0 1-2.4 0l-4-4a1.7 1.7 0 0 1 0-2.4l5.7-5.7a1.7 1.7 0 0 1 1.2-.5Zm2.7 3v.01" />,
  customers: <path d="M12.9 6.4a2.9 2.9 0 1 1-5.8 0 2.9 2.9 0 0 1 5.8 0ZM4.3 16.5c0-2.8 2.5-4.5 5.7-4.5s5.7 1.7 5.7 4.5" />,
  growth: <path d="M4.7 15.3a7.2 7.2 0 1 1 10.6 0M10 11.5l3.2-4.3m-2.2 4.3a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" />,
  discounts: <path d="m10 2.7 2 1.5 2.5-.1.6 2.4 2 1.5-.9 2.3.9 2.3-2 1.5-.6 2.4-2.5-.1-2 1.5-2-1.5-2.5.1-.6-2.4-2-1.5.9-2.3-.9-2.3 2-1.5.6-2.4 2.5.1 2-1.5Zm2.3 5.1-4.6 4.6M8 8v.01m4 4v.01" />,
  content: <path d="M5 3.3h10a1.7 1.7 0 0 1 1.7 1.7v7a1.7 1.7 0 0 1-1.7 1.7H5A1.7 1.7 0 0 1 3.3 12V5A1.7 1.7 0 0 1 5 3.3Zm-1.5 8 2.7-2.6a1 1 0 0 1 1.4 0l1.7 1.6 2.4-2.3a1 1 0 0 1 1.4 0l3.4 3.2M4.5 16.7h11M7.4 6.3v.01" />,
  markets: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM3.2 10h13.6M10 3c1.9 1.9 2.8 4.3 2.8 7s-.9 5.1-2.8 7c-1.9-1.9-2.8-4.3-2.8-7S8.1 4.9 10 3Z" />,
  analytics: <path d="M4.3 10.7h1.7v5.5H4.3v-5.5ZM9.2 3.8h1.7v12.4H9.2V3.8Zm4.9 3.7h1.7v8.7h-1.7V7.5Z" />,
  'online-store': <path d="M4.4 3.3h11.2l1.3 3.5a2.3 2.3 0 0 1-4.6.2 2.3 2.3 0 0 1-4.6 0 2.3 2.3 0 0 1-4.6-.2l1.3-3.5ZM4.3 9.2v6a1.5 1.5 0 0 0 1.5 1.5h8.4a1.5 1.5 0 0 0 1.5-1.5v-6M8 16.7v-3.5h4v3.5" />,
  add: <path d="M10 4.5v11M4.5 10h11" />,
  search: <path d="M14 8.8a5.2 5.2 0 1 1-10.4 0 5.2 5.2 0 0 1 10.4 0Zm-1.5 3.7 4 4" />,
  bell: <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5v2.8l-1.3 2.2a.7.7 0 0 0 .6 1h10.4a.7.7 0 0 0 .6-1l-1.3-2.2V7.5A4.5 4.5 0 0 0 10 3ZM8 13.7a2 2 0 0 0 4 0" />,
  view: <path d="M10 5c-3.2 0-5.9 1.9-7.2 5 1.3 3.1 4 5 7.2 5s5.9-1.9 7.2-5c-1.3-3.1-4-5-7.2-5Zm2.3 5a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0Z" />,
  // The settings list, a row of hairlines like the navigation beside it.
  plan: <path d="M6.5 3.5h7a1.2 1.2 0 0 1 1.2 1.2v10.6a1.2 1.2 0 0 1-1.2 1.2h-7a1.2 1.2 0 0 1-1.2-1.2V4.7a1.2 1.2 0 0 1 1.2-1.2ZM8 7.5h4M8 10.5h2.5M2.6 5.8v8.4M17.4 5.8v8.4" />,
  billing: <path d="M5 3.3h10v13.4l-1.7-1.2-1.6 1.2-1.7-1.2-1.7 1.2-1.6-1.2L5 16.7V3.3ZM7.6 7h4.8M7.6 10h4.8" />,
  payments: <path d="M4.3 4.8h11.4a1.5 1.5 0 0 1 1.5 1.5v7.4a1.5 1.5 0 0 1-1.5 1.5H4.3a1.5 1.5 0 0 1-1.5-1.5V6.3a1.5 1.5 0 0 1 1.5-1.5ZM2.8 8.3h14.4M5.8 12h2.4" />,
  checkout: <path d="M2.8 3.7h1.7l1.7 8.6h8.4l1.6-6.1H5M8.1 15.6a.9.9 0 1 1-1.8 0 .9.9 0 0 1 1.8 0Zm6.4 0a.9.9 0 1 1-1.8 0 .9.9 0 0 1 1.8 0Z" />,
  'customer-accounts': <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-4.8-1.7a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Zm-6.7 7c.6-1.8 2.3-2.8 4.5-2.8s3.9 1 4.5 2.8" />,
  shipping: <path d="M2.7 5h8.8v8.8H7.6m-2.9 0h-2V5Zm8.8 3h3l2.3 3v2.8h-1.2m-2.9 0h-1.2V8ZM7.6 14a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0Zm8.2 0a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0Z" />,
  taxes: <path d="M14.5 5.5l-9 9M8 6.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm7 6.4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z" />,
  locations: <path d="M10 17.2s5.5-4.7 5.5-9.1a5.5 5.5 0 1 0-11 0c0 4.4 5.5 9.1 5.5 9.1ZM12 8.2a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />,
  domains: <path d="M4.5 4h11A1.5 1.5 0 0 1 17 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4ZM3 7.5h14M5.5 5.8v.01M7.7 5.8v.01" />,
  'customer-events': <path d="m8.5 8.5 8 2.8-3.5 1.7-1.7 3.5-2.8-8ZM6 3.2l.6 1.9M3.2 6l1.9.6M9.8 3.7l-.8 1.5M3.7 9.8l1.5-.8" />,
  metafields: <path d="M16 5.5c0 1.2-2.7 2.2-6 2.2s-6-1-6-2.2 2.7-2.2 6-2.2 6 1 6 2.2Zm0 0v9c0 1.2-2.7 2.2-6 2.2s-6-1-6-2.2v-9M4 10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2" />,
  languages: <path d="M3 5.2h8M7 3.3v1.9m2.5 0C8.8 8 6.5 10.3 3.5 11.5M5 7.5c.8 1.5 2.3 2.9 4.2 3.7M9.5 16.7 13 8.5l3.5 8.2m-1.2-2.7h-4.6" />,
  privacy: <path d="M5.7 8.7h8.6a1.2 1.2 0 0 1 1.2 1.2v5.6a1.2 1.2 0 0 1-1.2 1.2H5.7a1.2 1.2 0 0 1-1.2-1.2V9.9a1.2 1.2 0 0 1 1.2-1.2Zm1.3 0V6.3a3 3 0 0 1 6 0v2.4" />,
  policies: <path d="M5.5 3.3h6l3.7 3.7v8.2a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 15.2V4.8a1.5 1.5 0 0 1 1.5-1.5Zm6 0V7h3.7M7 10.3h5.2M7 13.3h3.5" />,
  organization: <path d="M4 16.7V4.8a1.5 1.5 0 0 1 1.5-1.5H10a1.5 1.5 0 0 1 1.5 1.5v11.9M11.5 8h3A1.5 1.5 0 0 1 16 9.5v7.2M2.8 16.7h14.4M6.7 6.8h2M6.7 9.8h2M6.7 12.8h2" />,
  general: <path d="M3.7 3.5h12.6l1.4 3.9H2.3l1.4-3.9ZM3.6 7.4v8.2a1.5 1.5 0 0 0 1.5 1.5h9.8a1.5 1.5 0 0 0 1.5-1.5V7.4M8 17.1v-4.2h4v4.2" />,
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
  const stroked = outline || name in ACTIONS ? OUTLINE[name] : undefined;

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

  return _FilledIcon({ name: name as keyof typeof PATHS, size });
}

function _FilledIcon({ name, size }: { name: keyof typeof PATHS; size: number }): ReactElement {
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
  return value !== undefined && (value in PATHS || value in ACTIONS);
}
