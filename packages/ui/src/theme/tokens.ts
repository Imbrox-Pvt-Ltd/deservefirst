/**
 * UI · theme/tokens.ts
 * The brand's own facts, as opposed to the design system's.
 *
 * Colour and spacing now live in `system/colors` and `system/scales` — this is
 * only what the BRAND supplies: its name, its marks. The custom properties that
 * used to be here were overrides for the vendor design system, and both they
 * and `brandStyle()` went with it. Nothing referenced them by the end; leaving
 * them would have been a set of values that looked configurable and changed
 * nothing, which is worse than no configuration at all.
 * Layer: ui.
 */

import { branding } from '@deservefirst/config';

export const themeMeta = {
  platformName: branding.platformName,
  logoLight: branding.logo.light,
  logoDark: branding.logo.dark,
  mark: branding.logo.mark,
} as const;
