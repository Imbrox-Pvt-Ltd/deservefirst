/**
 * UI · kit/Card.tsx
 * A surface that holds a group of related things.
 *
 * The border is drawn in both schemes rather than relying on a shadow. A shadow
 * separates a white card from a grey page and does almost nothing between a
 * dark card and a dark page — which is how a dark mode ends up with cards that
 * are only findable by their content.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color } from '../system/colors';
import { SPACE, type SpaceToken } from '../system/scales';

export interface CardProps {
  readonly padding?: SpaceToken;
  /** `secondary` for a card nested inside another, so it recedes. */
  readonly background?: 'surface' | 'surfaceSecondary';
  /** Off for a card flush against a page edge on small screens. */
  readonly rounded?: boolean;
  readonly children: ReactNode;
}

export function Card({
  padding = '400',
  background = 'surface',
  rounded = true,
  children,
}: CardProps) {
  return (
    /**
     * The border and the corner live in CSS rather than here, with the same
     * values they always had. An inline style cannot be overridden by a rule,
     * so a card was the one surface a shell could not restyle — and the partner
     * chrome needs a shadowed, borderless card where the store admin wants an
     * outlined one. Background and padding stay inline because they are props.
     */
    <div
      className={`df-card${rounded ? ' df-card--rounded' : ''}`}
      style={{
        boxSizing: 'border-box',
        background: color(background),
        padding: SPACE[padding],
      }}
    >
      {children}
    </div>
  );
}
