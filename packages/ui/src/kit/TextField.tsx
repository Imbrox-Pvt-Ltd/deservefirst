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

import { useTranslate } from '../i18n/provider';
import { SPACE, type ControlSize } from '../system/scales';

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
  /** Says inside the field how much of `maxLength` is used. */
  readonly showCount?: boolean;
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
  showCount,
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
    className: `df-input df-input--${size}${monospaced ? ' df-input--mono' : ''}`,
    onBlur,
  };

  return (
    <div className="df-field">
      <label htmlFor={id} className={labelHidden ? 'df-visually-hidden' : 'df-field__label'}>
        {label}
      </label>

      {multiline ? (
        <textarea {...field} rows={multiline} />
      ) : prefix ? (
        /* The affix and the input share one bordered surface, so the pair
           reads as a single control rather than two adjacent ones. */
        <div className={`df-affix${hasError ? ' df-affix--error' : ''}`}>
          <span>{prefix}</span>
          <input {...field} type={type} />
        </div>
      ) : showCount && maxLength ? (
        <div className="df-counted">
          <input {...field} type={type} />
          <span aria-hidden="true">{`${value.length}/${maxLength}`}</span>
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
            style={{ paddingInlineEnd: 72 }}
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
            className="df-button df-button--plain df-field__reveal"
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
          className="df-field__help"
        >
          {helpText}
        </span>
      ) : null}

      {errorMessage ? (
        <span
          id={errorId}
          className="df-field__error"
        >
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
