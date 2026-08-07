/**
 * UI · kit/Divider.tsx
 * A rule between sections.
 *
 * `role="presentation"` — a divider is a visual grouping cue and announcing it
 * adds nothing a heading has not already said. Screen readers get the structure
 * from the headings above and below.
 * Layer: ui.
 */

import { color } from '../system/colors';

export interface DividerProps {
  readonly tone?: 'default' | 'strong';
}

export function Divider({ tone = 'default' }: DividerProps) {
  return (
    <hr
      role="presentation"
      style={{
        border: 0,
        borderTop: `1px solid ${color(tone === 'strong' ? 'borderStrong' : 'border')}`,
        margin: 0,
        width: '100%',
      }}
    />
  );
}
