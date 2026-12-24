'use client';

/**
 * UI · kit/RangeSlider.tsx
 * A value chosen from a range.
 *
 * A native `<input type="range">`, which arrow keys, home/end and page up/down
 * all already drive, and which a screen reader announces with its current value
 * and bounds. The value is also shown as text beside it: a slider whose position
 * is its only readout cannot be read at all by someone who cannot see it, and
 * cannot be set precisely by anyone.
 * Layer: ui.
 */

import { useId } from 'react';

import { color } from '../system/colors';
import { SPACE, TYPE } from '../system/scales';

export interface RangeSliderProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly disabled?: boolean;
  /** Shown beside the value — "%", "px". */
  readonly suffix?: string;
  readonly helpText?: string;
}

export function RangeSlider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  suffix,
  helpText,
}: RangeSliderProps) {
  const id = useId();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE['100'] }}>
      <label htmlFor={id} style={{ fontSize: TYPE.bodyMd.fontSize, color: color('text') }}>
        {label}
      </label>

      <div style={{ display: 'flex', alignItems: 'center', gap: SPACE['300'] }}>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ flex: 1, accentColor: color('primary') }}
        />
        {/* The number, not only the position. */}
        <span style={{ minWidth: 48, textAlign: 'end', fontSize: TYPE.bodySm.fontSize, color: color('textSecondary') }}>
          {value}
          {suffix}
        </span>
      </div>

      {helpText ? (
        <span style={{ fontSize: TYPE.bodySm.fontSize, color: color('textSecondary') }}>
          {helpText}
        </span>
      ) : null}
    </div>
  );
}
