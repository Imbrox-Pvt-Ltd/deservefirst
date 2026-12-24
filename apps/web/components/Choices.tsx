'use client';

/**
 * Web · components/Choices.tsx
 * One answer out of a few, all of them in sight: real radio buttons in a fieldset.
 * Layer: web.
 */

import { Text } from '@deservefirst/ui';

export function Choices<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  readonly legend: string;
  readonly name: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string; readonly disabled?: boolean }[];
  readonly onChange: (value: T) => void;
}) {
  return (
    <fieldset style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}>
      <legend style={{ padding: 0, marginBottom: 4 }}>
        <Text as="span" fontWeight="medium">
          {legend}
        </Text>
      </legend>
      {options.map((option) => (
        <label
          key={option.value}
          style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28, opacity: option.disabled ? 0.5 : 1 }}
        >
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          <Text as="span">{option.label}</Text>
        </label>
      ))}
    </fieldset>
  );
}
