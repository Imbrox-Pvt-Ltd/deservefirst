'use client';

/**
 * UI · kit/PasswordStrength.tsx
 * How strong the password being typed is.
 *
 * The bar and the words; the judgement itself lives in ./password-strength,
 * which is pure and has no imports. The words carry the meaning — a reader who
 * cannot see the colour is not missing the assessment.
 * Layer: ui.
 */

import { PASSWORD_MIN_LENGTH, isCommonPassword } from '@deservefirst/contracts';

import { assessPassword, type StrengthLevel } from './password-strength';
import { useTranslate } from '../i18n/provider';
import { color } from '../system/colors';
import { RADIUS, SPACE, TYPE } from '../system/scales';

export interface PasswordStrengthProps {
  readonly value: string;
}

const FILL: Record<StrengthLevel, { width: string; tone: string }> = {
  weak: { width: '25%', tone: 'critical' },
  fair: { width: '50%', tone: 'warning' },
  good: { width: '75%', tone: 'success' },
  strong: { width: '100%', tone: 'success' },
};

export function PasswordStrength({ value }: PasswordStrengthProps) {
  const t = useTranslate();
  const minimum = PASSWORD_MIN_LENGTH;
  // Refused whatever its length, so the meter must not call it good.
  const { level, advice } =
    value.length >= minimum && isCommonPassword(value)
      ? { level: 'weak' as const, advice: 'password.error.common' }
      : assessPassword(value, minimum);
  const fill = FILL[level];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE['100'] }}>
      <div
        // The bar is decoration; the words below carry the meaning, so a reader
        // who cannot see the colour is not missing the assessment.
        aria-hidden="true"
        style={{
          height: 4,
          borderRadius: RADIUS['full'],
          background: color('surfaceSelected'),
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: value.length === 0 ? '0%' : fill.width,
            background: color(fill.tone as 'critical'),
            transition: 'width 160ms ease-out, background 160ms ease-out',
          }}
        />
      </div>

      {/* Polite, because this updates on every keystroke — assertive would
          interrupt a screen reader mid-word, on every word. */}
      <span
        aria-live="polite"
        style={{
          fontSize: TYPE.bodySm.fontSize,
          lineHeight: TYPE.bodySm.lineHeight,
          color: color('textSecondary'),
        }}
      >
        {t(value.length === 0 ? 'password.advice.minimum' : advice, { min: minimum })}
      </span>
    </div>
  );
}
