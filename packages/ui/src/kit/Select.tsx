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

import { Icon } from '../components/icons';
import type { ControlSize } from '../system/scales';

export interface SelectOption {
  readonly label: string;
  readonly value: string;
}

/** Options under a heading of their own. */
export interface SelectGroup {
  readonly title: string;
  readonly options: readonly SelectOption[];
}

export interface SelectProps {
  readonly label: string;
  readonly labelHidden?: boolean;
  readonly options: readonly (SelectOption | SelectGroup)[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly size?: ControlSize;
  readonly helpText?: string;
  readonly error?: string | boolean;
  readonly name?: string;
}

const drawOption = (option: SelectOption) => (
  <option key={option.value} value={option.value}>
    {option.label}
  </option>
);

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
  const errorId = `${id}-error`;
  const hasError = Boolean(error);
  const errorMessage = typeof error === 'string' ? error : null;

  return (
    <div className="df-field">
      <label htmlFor={id} className={labelHidden ? 'df-visually-hidden' : 'df-field__label'}>
        {label}
      </label>

      <div className="df-select">
        <select
          id={id}
          name={name}
          value={value}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          aria-describedby={[helpText ? helpId : null, errorMessage ? errorId : null].filter(Boolean).join(' ') || undefined}
          onChange={(event) => onChange(event.target.value)}
          className={`df-input df-input--${size}`}
        >
          {options.map((option) =>
            'options' in option ? (
              <optgroup key={option.title} label={option.title}>
                {option.options.map(drawOption)}
              </optgroup>
            ) : (
              drawOption(option)
            ),
          )}
        </select>
        {/* Drawn over the control and not clickable, so a press still opens the
            native picker rather than landing on decoration. */}
        <Icon name="chevron-select" size={16} />
      </div>

      {helpText ? <span id={helpId} className="df-field__help">{helpText}</span> : null}
      {errorMessage ? <span id={errorId} className="df-field__error">{errorMessage}</span> : null}
    </div>
  );
}
