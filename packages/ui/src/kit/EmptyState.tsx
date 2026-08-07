/**
 * UI · kit/EmptyState.tsx
 * A region with nothing in it, saying why.
 *
 * Built rather than re-exported, and only now that a screen needs one: this
 * name was among the eleven removed from `primitives.ts` for having no usages,
 * and adding it back speculatively would have repeated the mistake.
 *
 * The rule it exists to enforce is that "empty" and "broken" look identical
 * unless something says otherwise. A blank pane is read as a failure, so every
 * empty state here MUST carry a reason, and the description is required for
 * that reason — not optional with a shrug.
 *
 * The action is a link, not a callback: extension code renders through this
 * (§22.2) and a serialisable prop is the only kind that survives the sandbox.
 * Layer: ui.
 */

import { Button } from './Button';
import { color } from '../system/colors';
import { SPACE, TYPE } from '../system/scales';

export interface EmptyStateProps {
  readonly heading: string;
  /** Required: an empty region with no explanation reads as a broken one. */
  readonly description: string;
  /** An optional way out, as a link. */
  readonly action?: { readonly label: string; readonly url: string };
}

export function EmptyState({ heading, description, action }: EmptyStateProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACE['200'],
        // Fills whatever it is given, so it centres inside a pane as readily as
        // inside a card.
        height: '100%',
        minHeight: 160,
        padding: SPACE['600'],
        textAlign: 'center',
      }}
    >
      <span
        style={{
          fontSize: TYPE.headingMd.fontSize,
          lineHeight: TYPE.headingMd.lineHeight,
          fontWeight: TYPE.headingMd.fontWeight,
          color: color('text'),
        }}
      >
        {heading}
      </span>

      <span
        style={{
          fontSize: TYPE.bodyMd.fontSize,
          lineHeight: TYPE.bodyMd.lineHeight,
          color: color('textSecondary'),
          // Long explanations are the common case here, and a full-width line
          // of prose is hard to read back to the start of.
          maxWidth: '46ch',
        }}
      >
        {description}
      </span>

      {action ? (
        <div style={{ marginBlockStart: SPACE['100'] }}>
          <Button url={action.url}>{action.label}</Button>
        </div>
      ) : null}
    </div>
  );
}
