/**
 * UI · theme/tokens.ts
 * Brand tokens layered over the base design system (§8.1). Every screen consumes
 * these, so re-theming or swapping the underlying component library never
 * changes a screen — which is the whole reason the templates sit behind this
 * package.
 * Layer: ui.
 */

import { branding } from '@deservefirst/config';

/**
 * Values map onto Polaris custom properties. Keeping them here rather than in
 * component files is what makes a rebrand a single edit.
 */
export const brandTokens = {
  '--p-color-bg-fill-brand': '#1f6feb',
  '--p-color-bg-fill-brand-hover': '#1a5fd0',
  '--p-color-bg-fill-brand-active': '#154fb0',
  '--p-color-text-brand-on-bg-fill': '#ffffff',
  '--p-color-border-brand': '#1f6feb',
  '--p-border-radius-200': '8px',

  /**
   * The field the session-less screens sit on (see AuthShell).
   *
   * Near-black rather than a light grey, and cooled slightly towards the brand
   * blue rather than neutral. It is the only full-bleed colour we own — every
   * other screen is a white admin — so it is what signing in is remembered as.
   * Prefixed `--df-` because it has no Polaris equivalent to override.
   */
  '--df-color-auth-backdrop': '#0d1117',
} as const satisfies Record<string, string>;

export const themeMeta = {
  platformName: branding.platformName,
  logoLight: branding.logo.light,
  logoDark: branding.logo.dark,
  mark: branding.logo.mark,
} as const;

/** Inline style object for the app shell's root element. */
export function brandStyle(): Record<string, string> {
  return { ...brandTokens };
}
