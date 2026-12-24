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
import { Icon, type IconName } from '../components/icons';

export type BadgeTone =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  /**
   * The same appearance as `warning`, kept as an alias.
   *
   * Screens hold their tones in typed lookup tables — `Record<Status,
   * BadgeTone>` — so this name is not only written in JSX where it could be
   * rewritten mechanically. It is also a fair English word for the state, and
   * carrying an alias costs one line where renaming it costs a pass over every
   * status map in the admin.
   */
  | 'attention'
  | 'critical';

const TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  neutral: { bg: color('surfaceSelected'), fg: color('text') },
  // Tinted like the others. On the neutral grey it read as a neutral one with a link in it.
  info: { bg: `color-mix(in srgb, ${color('link')} 11%, ${color('surface')})`, fg: color('link') },
  success: { bg: color('successSurface'), fg: color('successText') },
  warning: { bg: color('warningSurface'), fg: color('warningText') },
  attention: { bg: color('warningSurface'), fg: color('warningText') },
  critical: { bg: color('criticalSurface'), fg: color('criticalText') },
};

export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly icon?: IconName;
  readonly children: ReactNode;
}

export function Badge({ tone = 'neutral', icon, children }: BadgeProps) {
  const { bg, fg } = TONES[tone];

  return (
    <span
      className="df-status"
      style={{ background: bg, color: fg }}
    >
      {icon ? <Icon name={icon} size={14} outline /> : null}
      {children}
    </span>
  );
}
