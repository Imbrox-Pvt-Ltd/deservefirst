'use client';

/**
 * UI · kit/Checkbox.tsx
 * A box that is ticked or not.
 *
 * A NATIVE input, for the same reasons as Select: space toggles it, the label
 * click targets it, forms serialise it, and assistive technology already knows
 * what it is. `accent-color` restyles it to the brand without giving any of
 * that up — which is the whole trick, and the reason a custom div-with-an-icon
 * is not worth writing.
 * Layer: ui.
 */

import { useId, type ReactNode } from 'react';

import { color } from '../system/colors';
import { SPACE, TYPE } from '../system/scales';

export interface CheckboxProps {
  readonly label: ReactNode;
  /**
   * Keeps the label for assistive technology while hiding it visually — a
   * selection box in a table row, where the column header already says what the
   * column is but a screen reader still needs the row named.
   */
  readonly labelHidden?: boolean;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly helpText?: ReactNode;
  readonly name?: string;
  /** Neither on nor off — a "select all" over a partial selection. */
  readonly indeterminate?: boolean;
}

export function Checkbox({
  label,
  labelHidden,
  checked,
  onChange,
  disabled,
  helpText,
  name,
  indeterminate,
}: CheckboxProps) {
  const id = useId();
  const helpId = `${id}-help`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE['50'] }}>
      <label
        htmlFor={id}
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: SPACE['200'],
          cursor: disabled ? 'default' : 'pointer',
          color: disabled ? color('textDisabled') : color('text'),
          fontSize: TYPE.bodyMd.fontSize,
          lineHeight: TYPE.bodyMd.lineHeight,
        }}
      >
        <input
          id={id}
          name={name}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={helpText ? helpId : undefined}
          // Indeterminate is a DOM property with no attribute, so it can only
          // be set through a ref — which is exactly what this callback is.
          ref={(node) => {
            if (node) node.indeterminate = Boolean(indeterminate);
          }}
          onChange={(event) => onChange(event.target.checked)}
          style={{
            width: 16,
            height: 16,
            marginTop: 2,
            flexShrink: 0,
            accentColor: color('brand'),
            cursor: disabled ? 'default' : 'pointer',
          }}
        />
        <span
          style={
            labelHidden
              ? {
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clip: 'rect(0 0 0 0)',
                  whiteSpace: 'nowrap',
                }
              : undefined
          }
        >
          {label}
        </span>
      </label>

      {helpText ? (
        <span
          id={helpId}
          style={{
            marginInlineStart: 24,
            fontSize: TYPE.bodySm.fontSize,
            color: color('textSecondary'),
          }}
        >
          {helpText}
        </span>
      ) : null}
    </div>
  );
}
