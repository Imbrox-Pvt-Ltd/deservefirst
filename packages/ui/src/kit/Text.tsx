/**
 * UI · kit/Text.tsx
 * Every piece of text in the product.
 *
 * The most-used component we have — 371 usages — so its API is worth getting
 * right and worth keeping small.
 *
 * `as` and `variant` are SEPARATE on purpose. The element decides what the
 * document means (a page has one h1, a card title may be an h2 or a span
 * depending on where the card sits); the variant decides what it looks like.
 * Fusing them forces a choice between a correct outline and correct type, and
 * screen readers navigate by the outline.
 *
 * The type itself is a CLASS, not an inline style. Inline wins over every rule,
 * so while the sizes were written here no shell could set its own type scale —
 * the partner chrome's 20px page title was written, shipped, and silently lost
 * to `Text`'s inline 24px, which is exactly the trap already found in `Card`
 * and `Page`. Colour, alignment and truncation stay inline because they are
 * per-instance answers; the scale is a per-surface one.
 *
 * `styles.css` carries one rule per token and `tests/type-scale.test.mjs` fails
 * if the two ever disagree.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color } from '../system/colors';
import { TYPE, type TypeToken } from '../system/scales';

export type TextTone =
  | 'default'
  | 'subdued'
  | 'critical'
  | 'success'
  | 'warning'
  /** Same colour as `warning`; kept because screens already say it. */
  | 'caution'
  | 'onBrand';

const TONE_COLOR: Record<TextTone, string> = {
  default: color('text'),
  subdued: color('textSecondary'),
  critical: color('criticalText'),
  success: color('successText'),
  warning: color('warningText'),
  caution: color('warningText'),
  onBrand: color('textOnBrand'),
};

export interface TextProps {
  /** The element rendered. Choose for document structure, not appearance. */
  readonly as?: 'p' | 'span' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'div' | 'legend';
  readonly variant?: TypeToken;
  readonly tone?: TextTone;
  readonly alignment?: 'start' | 'center' | 'end';
  /** Overrides the variant's weight. For emphasis inside a run of body text. */
  readonly fontWeight?: 'regular' | 'medium' | 'semibold' | 'bold';
  /**
   * Clamps to a number of lines with an ellipsis.
   *
   * A number, not a boolean: single-line truncation and a three-line clamp are
   * the same feature, and having only the first is why long titles get their
   * own bespoke CSS every time.
   */
  readonly truncate?: number | boolean;
  /**
   * Lets a long unbroken run — an order reference, a URL, a hostname — wrap
   * mid-word instead of pushing its container wider than the screen.
   */
  readonly breakWord?: boolean;
  readonly children: ReactNode;
}

const WEIGHT = { regular: 450, medium: 500, semibold: 650, bold: 700 } as const;

export function Text({
  as: Element = 'span',
  variant = 'bodyMd',
  tone = 'default',
  alignment,
  fontWeight,
  truncate,
  breakWord,
  children,
}: TextProps) {
  return (
    <Element
      className={`df-text df-text--${variant}`}
      style={{
        // An explicit weight is a per-instance override and still wins; the
        // variant's own weight comes from the class so a scope can change it.
        ...(fontWeight ? { fontWeight: WEIGHT[fontWeight] } : {}),
        color: TONE_COLOR[tone],
        ...(alignment ? { textAlign: alignment } : {}),
        ...(breakWord ? { overflowWrap: 'anywhere' as const } : {}),
        ...(truncate
          ? {
              display: '-webkit-box',
              // `true` means one line, which is what truncation usually means.
              WebkitLineClamp: truncate === true ? 1 : truncate,
              WebkitBoxOrient: 'vertical' as const,
              overflow: 'hidden',
              // Without this a long unbroken string — an order reference, a
              // URL — overflows the clamp instead of being cut by it.
              overflowWrap: 'anywhere' as const,
            }
          : {}),
      }}
    >
      {children}
    </Element>
  );
}
