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
import { Text } from './Text';

export interface CardProps {
  readonly padding?: SpaceToken;
  /** `secondary` for a card nested inside another, so it recedes. */
  readonly background?: 'surface' | 'surfaceSecondary';
  /** Off for a card flush against a page edge on small screens. */
  readonly rounded?: boolean;
  /** What the section is called. Drawn above the card, as the section's `h2`. */
  readonly title?: ReactNode;
  /** One line under the title that explains the section. */
  readonly description?: ReactNode;
  /** At the end of the title's row: a status, a count, a button. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

export function Card({
  padding = '400',
  background = 'surface',
  rounded = true,
  title,
  description,
  actions,
  children,
}: CardProps) {
  const card = (
    /**
     * Border, corner and shadow live in the stylesheet: an inline style cannot
     * be overridden by a rule, and each frame draws a card its own way.
     * Background and padding stay inline because they are props.
     */
    <div
      className={[
        'df-card',
        rounded ? 'df-card--rounded' : '',
        background === 'surfaceSecondary' ? 'df-card--secondary' : '',
      ].filter(Boolean).join(' ')}
      style={{ boxSizing: 'border-box', background: color(background), padding: SPACE[padding] }}
    >
      {children}
    </div>
  );
  if (!title && !actions) return card;

  return (
    <section className="df-section">
      <div className="df-section__head">
        <div className="df-section__words">
          {title ? <Text as="h2" variant="headingMd">{title}</Text> : null}
          {description ? <Text as="p" tone="subdued">{description}</Text> : null}
        </div>
        {actions}
      </div>
      {card}
    </section>
  );
}
