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
  /**
   * Per-edge padding. Logical names (block/inline, start/end) rather than
   * top/left, so the same markup is correct in a right-to-left locale — which
   * markets makes a shipped requirement, not a nicety.
   */
  readonly paddingBlockStart?: SpaceToken;
  readonly paddingBlockEnd?: SpaceToken;
  readonly paddingInlineStart?: SpaceToken;
  readonly paddingInlineEnd?: SpaceToken;
  readonly borderRadius?: RadiusToken;
  readonly borderColor?: 'border' | 'borderStrong' | 'critical' | 'brand';
  /** A number, or a token string like `"025"` as the screens already write. */
  readonly borderWidth?: 0 | 1 | 2 | string;
  /**
   * A rule on one edge — how a list draws its row separators without a table.
   * Widths are strings because they arrive as `"025"`-style tokens from the
   * screens; only 0/1/2px are meaningful for a hairline.
   */
  readonly borderBlockStartWidth?: string;
  readonly borderBlockEndWidth?: string;
  readonly borderInlineStartWidth?: string;
  readonly borderInlineEndWidth?: string;
  /** Caps the width. A token-free value because widths are content-driven. */
  readonly maxWidth?: string;
  readonly minWidth?: string;
  readonly width?: string;
  readonly minHeight?: string;
  /** Confines an overflowing child — a wide table — to its own scroll. */
  readonly overflowX?: 'visible' | 'auto' | 'hidden';
  /** For a pane that scrolls independently of the page — an editor sidebar. */
  readonly overflowY?: 'visible' | 'auto' | 'hidden' | 'scroll';
  /**
   * The element rendered. For when a box IS a landmark or a list item — a
   * settings rail is a `nav`, and a div wrapping links is not navigable by
   * anyone using landmarks to move around.
   */
  readonly as?: 'div' | 'nav' | 'section' | 'aside' | 'header' | 'footer' | 'li' | 'ul' | 'span';
  readonly children?: ReactNode;
}

export function Box({
  background = 'transparent',
  padding,
  paddingBlock,
  paddingInline,
  paddingBlockStart,
  paddingBlockEnd,
  paddingInlineStart,
  paddingInlineEnd,
  borderRadius,
  borderColor,
  borderWidth,
  borderBlockStartWidth,
  borderBlockEndWidth,
  borderInlineStartWidth,
  borderInlineEndWidth,
  maxWidth,
  minWidth,
  width,
  minHeight,
  overflowX,
  overflowY,
  as: Element = 'div',
  children,
}: BoxProps) {
  /** A per-edge rule, in the box's border colour. */
  const edge = (value: string | undefined) =>
    value === undefined ? {} : { width: `${Number(value.replace(/^0+(?=\d)/, '')) || 1}px` };
  /**
   * A border is only drawn when a colour is named. Defaulting the width to 1
   * whenever a colour appears is what stops `borderColor` silently doing
   * nothing — the commonest way a border prop gets reported as broken.
   */
  const resolvedWidth =
    typeof borderWidth === 'string'
      ? Number(borderWidth.replace(/^0+(?=\d)/, '')) || 1
      : (borderWidth ?? (borderColor ? 1 : 0));

  return (
    <Element
      style={{
        boxSizing: 'border-box',
        ...(background === 'transparent'
          ? {}
          : { background: color(background as keyof ColorScale) }),
        ...(padding ? { padding: SPACE[padding] } : {}),
        ...(paddingBlock ? { paddingBlock: SPACE[paddingBlock] } : {}),
        ...(paddingInline ? { paddingInline: SPACE[paddingInline] } : {}),
        ...(paddingBlockStart ? { paddingBlockStart: SPACE[paddingBlockStart] } : {}),
        ...(paddingBlockEnd ? { paddingBlockEnd: SPACE[paddingBlockEnd] } : {}),
        ...(paddingInlineStart ? { paddingInlineStart: SPACE[paddingInlineStart] } : {}),
        ...(paddingInlineEnd ? { paddingInlineEnd: SPACE[paddingInlineEnd] } : {}),
        ...(borderRadius ? { borderRadius: RADIUS[borderRadius] } : {}),
        ...(resolvedWidth
          ? {
              borderStyle: 'solid',
              borderWidth: resolvedWidth,
              borderColor: color((borderColor ?? 'border') as keyof ColorScale),
            }
          : {}),
        ...(borderBlockStartWidth
          ? { borderBlockStartStyle: 'solid' as const, borderBlockStartColor: color((borderColor ?? 'border') as keyof ColorScale), ...{ borderBlockStartWidth: edge(borderBlockStartWidth).width } }
          : {}),
        ...(borderBlockEndWidth
          ? { borderBlockEndStyle: 'solid' as const, borderBlockEndColor: color((borderColor ?? 'border') as keyof ColorScale), ...{ borderBlockEndWidth: edge(borderBlockEndWidth).width } }
          : {}),
        ...(borderInlineStartWidth
          ? { borderInlineStartStyle: 'solid' as const, borderInlineStartColor: color((borderColor ?? 'border') as keyof ColorScale), ...{ borderInlineStartWidth: edge(borderInlineStartWidth).width } }
          : {}),
        ...(borderInlineEndWidth
          ? { borderInlineEndStyle: 'solid' as const, borderInlineEndColor: color((borderColor ?? 'border') as keyof ColorScale), ...{ borderInlineEndWidth: edge(borderInlineEndWidth).width } }
          : {}),
        ...(maxWidth ? { maxWidth } : {}),
        ...(minWidth ? { minWidth } : {}),
        ...(width ? { width } : {}),
        ...(minHeight ? { minHeight } : {}),
        ...(overflowX ? { overflowX } : {}),
        ...(overflowY ? { overflowY } : {}),
      }}
    >
      {children}
    </Element>
  );
}
