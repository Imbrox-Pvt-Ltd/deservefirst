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
import { RADIUS, SPACE, type SpaceToken } from '../system/scales';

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
    <div
      style={{
        boxSizing: 'border-box',
        background: color(background),
        border: `1px solid ${color('border')}`,
        borderRadius: rounded ? RADIUS[300] : 0,
        padding: SPACE[padding],
      }}
    >
      {children}
    </div>
  );
}
