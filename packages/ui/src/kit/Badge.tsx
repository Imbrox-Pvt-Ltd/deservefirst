/**
 * UI · kit/Badge.tsx
 * A small status word — paid, unfulfilled, draft.
 *
 * TONE IS NEVER THE ONLY SIGNAL. The label always carries the meaning, because
 * roughly one in twelve men cannot separate the red and green a status column
 * relies on, and a badge that says nothing without its colour says nothing to
 * them. That is why there is no icon-only or dot-only variant here.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color } from '../system/colors';
import { RADIUS, SPACE, TYPE } from '../system/scales';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'critical';

const TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  neutral: { bg: color('surfaceSelected'), fg: color('text') },
  info: { bg: color('surfaceSelected'), fg: color('link') },
  success: { bg: color('successSurface'), fg: color('successText') },
  warning: { bg: color('warningSurface'), fg: color('warningText') },
  critical: { bg: color('criticalSurface'), fg: color('criticalText') },
};

export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
}

export function Badge({ tone = 'neutral', children }: BadgeProps) {
  const { bg, fg } = TONES[tone];

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: bg,
        color: fg,
        borderRadius: RADIUS[200],
        padding: `${SPACE[50]} ${SPACE[200]}`,
        fontSize: TYPE.bodySm.fontSize,
        lineHeight: TYPE.bodySm.lineHeight,
        fontWeight: 500,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}
