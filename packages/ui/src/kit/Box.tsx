/**
 * UI · kit/Box.tsx
 * A rectangle with padding, a background and a border. Nothing else.
 *
 * The escape hatch that is deliberately NOT an escape hatch. Every design
 * system grows a component like this, and it either takes a `style` prop and
 * becomes the hole through which the system leaks, or it takes named tokens and
 * stays inside it. This takes tokens — see kit/README.md for why that is a
 * security property and not a preference.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color, type ColorScale } from '../system/colors';
import { RADIUS, SPACE, type RadiusToken, type SpaceToken } from '../system/scales';

/** Surfaces a box may sit on. A subset of the palette, by role. */
export type BoxBackground =
  | 'surface'
  | 'surfaceSecondary'
  | 'surfaceSelected'
  | 'criticalSurface'
  | 'successSurface'
  | 'warningSurface'
  | 'brand'
  | 'inverseBg'
  | 'transparent';

export interface BoxProps {
  readonly background?: BoxBackground;
  readonly padding?: SpaceToken;
  readonly paddingBlock?: SpaceToken;
  readonly paddingInline?: SpaceToken;
  readonly borderRadius?: RadiusToken;
  readonly borderColor?: 'border' | 'borderStrong' | 'critical' | 'brand';
  readonly borderWidth?: 0 | 1 | 2;
  /** Caps the width. A token-free value because widths are content-driven. */
  readonly maxWidth?: string;
  readonly width?: string;
  readonly minHeight?: string;
  /** Confines an overflowing child — a wide table — to its own scroll. */
  readonly overflowX?: 'visible' | 'auto' | 'hidden';
  readonly children?: ReactNode;
}

export function Box({
  background = 'transparent',
  padding,
  paddingBlock,
  paddingInline,
  borderRadius,
  borderColor,
  borderWidth,
  maxWidth,
  width,
  minHeight,
  overflowX,
  children,
}: BoxProps) {
  /**
   * A border is only drawn when a colour is named. Defaulting the width to 1
   * whenever a colour appears is what stops `borderColor` silently doing
   * nothing — the commonest way a border prop gets reported as broken.
   */
  const resolvedWidth = borderWidth ?? (borderColor ? 1 : 0);

  return (
    <div
      style={{
        boxSizing: 'border-box',
        ...(background === 'transparent'
          ? {}
          : { background: color(background as keyof ColorScale) }),
        ...(padding ? { padding: SPACE[padding] } : {}),
        ...(paddingBlock ? { paddingBlock: SPACE[paddingBlock] } : {}),
        ...(paddingInline ? { paddingInline: SPACE[paddingInline] } : {}),
        ...(borderRadius ? { borderRadius: RADIUS[borderRadius] } : {}),
        ...(resolvedWidth
          ? {
              borderStyle: 'solid',
              borderWidth: resolvedWidth,
              borderColor: color((borderColor ?? 'border') as keyof ColorScale),
            }
          : {}),
        ...(maxWidth ? { maxWidth } : {}),
        ...(width ? { width } : {}),
        ...(minHeight ? { minHeight } : {}),
        ...(overflowX ? { overflowX } : {}),
      }}
    >
      {children}
    </div>
  );
}
