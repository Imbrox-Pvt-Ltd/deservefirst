'use client';

/**
 * UI · kit/TextField.tsx
 * A labelled text input.
 *
 * `onChange` hands over the VALUE, not the event. Every caller wanted the value
 * and none wanted the event, so `onChange={setEmail}` works directly — and a
 * synthetic event is not serialisable, which rules it out for the extension
 * sandbox anyway (kit/README.md).
 *
 * The label, the help text and the error are wired to the input with real ids.
 * A visually adjacent label that is not programmatically associated is the
 * commonest accessibility failure in an admin, and it is invisible until
 * somebody uses a screen reader and hears "edit text, blank".
 * Layer: ui.
 */

import { useId, useState, type ReactNode } from 'react';

import { color } from '../system/colors';
import { useTranslate } from '../i18n/provider';
import { CONTROL_HEIGHT, RADIUS, SPACE, TYPE, type ControlSize } from '../system/scales';

export interface TextFieldProps {
  readonly label: string;
  /** Keeps the label for assistive tech while hiding it visually. */
  readonly labelHidden?: boolean;
  readonly type?:
    | 'text'
    | 'email'
    | 'password'
    | 'search'
    | 'tel'
    | 'url'
    | 'number'
    | 'date'
    | 'time'
    | 'datetime-local';
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly autoComplete?: string;
  readonly autoFocus?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly size?: ControlSize;
  /** Guidance shown under the field, before anything has gone wrong. */
  readonly helpText?: ReactNode;
  /** A message, or true to mark the field without one. */
  readonly error?: string | boolean;
  readonly name?: string;
  /**
   * A fixed leading affix — a currency symbol, an https:// — shown inside the
   * field. Part of the control rather than a separate label, because it is not
   * something anyone types and not something they should be able to delete.
   */
  readonly prefix?: string;
  /**
   * A control sharing the field's row — a unit selector, a "browse" button.
   * Rendered beside the input rather than inside it, so it keeps its own
   * focus and its own label.
   */
  readonly connectedRight?: ReactNode;
  /** Fires when focus leaves. For validating a field on the way out. */
  readonly onBlur?: () => void;
  /** Caps input length. Enforced by the browser, so paste is capped too. */
  readonly maxLength?: number;
  /** Bounds for a numeric field. Ignored by the browser on other types. */
  readonly min?: number;
  readonly max?: number;
  /**
   * A fixed-width face, for values read character by character — a Liquid
   * snippet, an API key, a colour. Proportional type makes `l` and `1`
   * indistinguishable in exactly those places.
   */
  readonly monospaced?: boolean;
  /**
   * The soft keyboard to offer. `numeric` for a one-time code — six digits on a
   * full keyboard while glancing at another app is a needless error.
   */
  readonly inputMode?: 'text' | 'numeric' | 'tel' | 'email' | 'url' | 'decimal' | 'search';
  /**
   * Offers a control to reveal a password.
   *
   * Only meaningful on `type="password"`. Somebody typing a long passphrase on
   * a phone keyboard cannot see what they typed, and the usual response to that
   * is to pick a shorter password — which is the opposite of what the field is
   * for. Hidden by default, always: revealed-by-default is a password on a
   * screen in an office.
   */
  readonly revealable?: boolean;
  readonly multiline?: number;
}

export function TextField({
  label,
  labelHidden,
  type = 'text',
  value,
  onChange,
  placeholder,
  autoComplete,
  autoFocus,
  disabled,
  readOnly,
  required,
  size = 'medium',
  helpText,
  error,
  name,
  prefix,
  connectedRight,
  onBlur,
  maxLength,
  min,
  max,
  monospaced,
  inputMode,
  revealable,
  multiline,
}: TextFieldProps) {
  const id = useId();
  const t = useTranslate();
  const [revealed, setRevealed] = useState(false);
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const hasError = Boolean(error);
  const errorMessage = typeof error === 'string' ? error : null;

  /**
   * Both are listed when both exist. Naming only the error loses the guidance
   * at exactly the moment somebody is trying to satisfy it.
   */
  const describedBy = [helpText ? helpId : null, errorMessage ? errorId : null]
    .filter(Boolean)
    .join(' ');

  const field = {
    id,
    name,
    value,
    placeholder,
    autoComplete,
    autoFocus,
    disabled,
    readOnly,
    required,
    maxLength,
    min,
    max,
    inputMode,
    'aria-invalid': hasError || undefined,
    'aria-describedby': describedBy || undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    style: {
      boxSizing: 'border-box' as const,
      width: '100%',
      minHeight: multiline ? undefined : CONTROL_HEIGHT[size],
      padding: `${SPACE['150']} ${SPACE['300']}`,
      borderRadius: RADIUS['200'],
      border: `1px solid ${hasError ? color('critical') : color('borderStrong')}`,
      background: disabled ? color('surfaceSecondary') : color('surface'),
      color: disabled ? color('textDisabled') : color('text'),
      fontSize: TYPE.control.fontSize,
      lineHeight: TYPE.control.lineHeight,
      fontFamily: monospaced
        ? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
        : 'inherit',
      outline: 'none',
      resize: multiline ? ('vertical' as const) : undefined,
    },
    /**
     * The focus ring is drawn here rather than with `:focus-visible` in CSS,
     * because the kit ships no stylesheet. It is a real 2px ring in a colour
     * tested for 3:1 against both surfaces — a browser default outline is the
     * first thing a custom border hides, and losing it makes the admin
     * unusable by keyboard.
     */
    onFocus: (event: { currentTarget: HTMLElement }) => {
      event.currentTarget.style.borderColor = color('focusRing');
      event.currentTarget.style.boxShadow = `0 0 0 2px ${color('focusRing')}40`;
    },
    onBlur: (event: { currentTarget: HTMLElement }) => {
      event.currentTarget.style.borderColor = hasError ? color('critical') : color('borderStrong');
      event.currentTarget.style.boxShadow = 'none';
      onBlur?.();
    },
  };

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: SPACE['100'] }}>
      <label
        htmlFor={id}
        style={
          labelHidden
            ? {
                // Not `display: none` — that removes it from the accessibility
                // tree, which is the one thing a hidden label must not lose.
                position: 'absolute',
                width: 1,
                height: 1,
                overflow: 'hidden',
                clip: 'rect(0 0 0 0)',
                whiteSpace: 'nowrap',
              }
            : {
                fontSize: TYPE.bodyMd.fontSize,
                lineHeight: TYPE.bodyMd.lineHeight,
                color: color('text'),
              }
        }
      >
        {label}
      </label>

      {multiline ? (
        <textarea {...field} rows={multiline} />
      ) : prefix ? (
        /* The affix and the input share one bordered surface, so the pair
           reads as a single control rather than two adjacent ones. */
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: SPACE['100'],
            paddingInlineStart: SPACE['300'],
            borderRadius: RADIUS['200'],
            border: `1px solid ${hasError ? color('critical') : color('borderStrong')}`,
            background: color('surface'),
          }}
        >
          <span style={{ color: color('textSecondary'), fontSize: TYPE.control.fontSize }}>
            {prefix}
          </span>
          <input
            {...field}
            type={type}
            style={{ ...field.style, border: 'none', background: 'transparent', paddingInlineStart: 0 }}
          />
        </div>
      ) : connectedRight ? (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: SPACE['200'] }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <input {...field} type={type} />
          </div>
          {connectedRight}
        </div>
      ) : revealable && type === 'password' ? (
        <div style={{ position: 'relative', display: 'flex' }}>
          <input
            {...field}
            type={revealed ? 'text' : 'password'}
            style={{ ...field.style, paddingInlineEnd: SPACE['1000'] }}
          />
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            /**
             * Named for what pressing it DOES, and it changes — a control
             * labelled "password" tells a screen reader nothing about state.
             *
             * A TERNARY of two literals, which is the third shape the attribute
             * denylist could not see (**B73-004**): the attribute is an
             * expression, so a sweep for `aria-label="…"` reads straight past
             * two English sentences.
             */
            aria-label={revealed ? t('kit.password.hide') : t('kit.password.show')}
            aria-pressed={revealed}
            style={{
              position: 'absolute',
              insetInlineEnd: SPACE['200'],
              top: '50%',
              transform: 'translateY(-50%)',
              border: 0,
              background: 'transparent',
              color: color('textSecondary'),
              cursor: 'pointer',
              fontSize: 12,
              padding: SPACE['100'],
              fontFamily: 'inherit',
            }}
          >
            {revealed ? t('kit.password.hideShort') : t('kit.password.showShort')}
          </button>
        </div>
      ) : (
        <input {...field} type={type} />
      )}

      {helpText ? (
        <span
          id={helpId}
          style={{
            fontSize: TYPE.bodySm.fontSize,
            lineHeight: TYPE.bodySm.lineHeight,
            color: color('textSecondary'),
          }}
        >
          {helpText}
        </span>
      ) : null}

      {errorMessage ? (
        <span
          id={errorId}
          style={{
            fontSize: TYPE.bodySm.fontSize,
            lineHeight: TYPE.bodySm.lineHeight,
            color: color('criticalText'),
          }}
        >
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
