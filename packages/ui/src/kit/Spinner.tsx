'use client';

/**
 * UI · kit/Spinner.tsx
 * Work in progress, where there is no control to put it on.
 *
 * Carries an accessible name, because a spinner with none is announced as
 * nothing at all and the reader is left with a silent pause. Where the work
 * belongs to a specific control, that control's own `loading` is better — this
 * is for a region that is filling in.
 *
 * That name used to be a DEFAULT PARAMETER — `accessibilityLabel = 'Loading'`
 * — which is the one place in a component a translator cannot reach: the
 * default is bound before the body runs, so no `useTranslate()` anywhere below
 * it would have made a difference (**B73-004**). It resolves in the body now,
 * which is the same move `IndexFilters` made one batch ago.
 * Layer: ui.
 */

import { color } from '../system/colors';
import { useTranslate } from '../i18n/provider';

export interface SpinnerProps {
  readonly size?: 'small' | 'large';
  readonly accessibilityLabel?: string;
}

export function Spinner({ size = 'small', accessibilityLabel }: SpinnerProps) {
  const t = useTranslate();
  const px = size === 'large' ? 28 : 16;

  return (
    <span
      role="status"
      aria-label={accessibilityLabel ?? t('kit.loading')}
      style={{
        display: 'inline-block',
        width: px,
        height: px,
        borderRadius: '50%',
        border: `2px solid ${color('border')}`,
        borderTopColor: color('brand'),
        animation: 'df-spin 700ms linear infinite',
      }}
    />
  );
}
