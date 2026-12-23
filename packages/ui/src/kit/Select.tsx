'use client';

/**
 * UI · kit/Select.tsx
 * Choosing one of a list.
 *
 * A NATIVE `<select>`, deliberately, and this is where the plan to reach for a
 * headless library was wrong. A custom listbox has to reimplement type-ahead,
 * home/end, page up/down, screen-reader semantics and the platform's own
 * picker — and on a phone it replaces a wheel that people already know with a
 * div. The native control gets all of that for free and is more robust than
 * anything we would write. A dependency here would buy nothing.
 *
 * The chevron is ours because `appearance: none` removes the platform's, which
 * is the one part of the native control worth replacing — its position and
 * colour are not adjustable otherwise.
 * Layer: ui.
 */

import { useId } from 'react';

import { color } from '../system/colors';
import { CONTROL_HEIGHT, RADIUS, SPACE, TYPE, type ControlSize } from '../system/scales';

export interface SelectOption {
  readonly label: string;
  readonly value: string;
}

export interface SelectProps {
  readonly label: string;
  readonly labelHidden?: boolean;
  readonly options: readonly SelectOption[] | SelectOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly size?: ControlSize;
  readonly helpText?: string;
  readonly error?: string | boolean;
  readonly name?: string;
}

export function Select({
  label,
  labelHidden,
  options,
  value,
  onChange,
  disabled,
  size = 'medium',
  helpText,
  error,
  name,
}: SelectProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const hasError = Boolean(error);
  const errorMessage = typeof error === 'string' ? error : null;

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: SPACE['100'] }}>
      <label
        htmlFor={id}
        style={
          labelHidden
            ? { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }
            : { fontSize: TYPE.bodyMd.fontSize, lineHeight: TYPE.bodyMd.lineHeight, color: color('text') }
        }
      >
        {label}
      </label>

      <div style={{ position: 'relative', display: 'flex' }}>
        <select
          id={id}
          name={name}
          value={value}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          aria-describedby={helpText ? helpId : undefined}
          onChange={(event) => onChange(event.target.value)}
          style={{
            boxSizing: 'border-box',
            width: '100%',
            minHeight: CONTROL_HEIGHT[size],
            // Room on the trailing side for the chevron drawn over it.
            padding: `${SPACE['150']} ${SPACE['1000']} ${SPACE['150']} ${SPACE['300']}`,
            borderRadius: RADIUS['200'],
            border: `1px solid ${hasError ? color('critical') : color('borderStrong')}`,
            background: disabled ? color('surfaceSecondary') : color('surface'),
            color: disabled ? color('textDisabled') : color('text'),
            fontSize: TYPE.control.fontSize,
            lineHeight: TYPE.control.lineHeight,
            fontFamily: 'inherit',
            appearance: 'none',
            outline: 'none',
            cursor: disabled ? 'default' : 'pointer',
          }}
          onFocus={(event) => {
            event.currentTarget.style.borderColor = color('focusRing');
            event.currentTarget.style.boxShadow = `0 0 0 2px ${color('focusRing')}40`;
          }}
          onBlur={(event) => {
            event.currentTarget.style.borderColor = hasError ? color('critical') : color('borderStrong');
            event.currentTarget.style.boxShadow = 'none';
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {/* Drawn over the control and not clickable, so a press still opens the
            native picker rather than landing on decoration. */}
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            insetInlineEnd: SPACE['300'],
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
            color: color('textSecondary'),
            fontSize: 11,
          }}
        >
          ▼
        </span>
      </div>

      {helpText ? (
        <span id={helpId} style={{ fontSize: TYPE.bodySm.fontSize, color: color('textSecondary') }}>
          {helpText}
        </span>
      ) : null}
      {errorMessage ? (
        <span style={{ fontSize: TYPE.bodySm.fontSize, color: color('criticalText') }}>
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
