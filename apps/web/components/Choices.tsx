'use client';

/**
 * Web · components/Choices.tsx
 * One answer out of a few, all of them in sight: real radio buttons in a fieldset.
 *
 * The help and the error belong to the whole question, so the group is described
 * by them and they are heard when it is entered.
 * Layer: web.
 */

import { Text } from '@deservefirst/ui';
import { useId } from 'react';

export interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
  /** One line under this answer. */
  readonly help?: string;
  readonly disabled?: boolean;
}

export function Choices<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  help,
  error,
  disabled = false,
}: {
  readonly legend: string;
  readonly name: string;
  /** Null while nothing has been answered. */
  readonly value: T | null;
  readonly options: readonly Choice<T>[];
  readonly onChange: (value: T) => void;
  readonly help?: string;
  readonly error?: string;
  /** Turns the whole question off. */
  readonly disabled?: boolean;
}) {
  const id = useId();
  const described = [help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');
  return (
    <fieldset className="df-choices" disabled={disabled} aria-describedby={described || undefined}>
      <legend>
        <Text as="span" fontWeight="medium">
          {legend}
        </Text>
      </legend>
      {help ? (
        <div id={`${id}-help`}>
          <Text as="p" variant="bodySm" tone="subdued">
            {help}
          </Text>
        </div>
      ) : null}
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          <span>
            {option.label}
            {option.help ? (
              <Text as="p" variant="bodySm" tone="subdued">
                {option.help}
              </Text>
            ) : null}
          </span>
        </label>
      ))}
      {error ? (
        <div id={`${id}-error`} role="alert">
          <Text as="p" variant="bodySm" tone="critical">
            {error}
          </Text>
        </div>
      ) : null}
    </fieldset>
  );
}
