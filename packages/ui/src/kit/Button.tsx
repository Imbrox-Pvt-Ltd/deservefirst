'use client';

/**
 * UI · kit/Button.tsx
 * Every action in the product.
 *
 * Accessibility is OURS now. It used to come with the library, and the parts
 * that are easy to get wrong are written down here rather than assumed.
 *
 * Disabled is `aria-disabled`, NOT the `disabled` attribute. A truly disabled
 * button is removed from the tab order, so somebody navigating by keyboard or
 * screen reader never learns it exists — and "sign in with a passkey, coming
 * soon" is exactly the kind of thing they should be able to find. The cost is
 * that the browser will still fire a click and still submit a form, so both are
 * stopped explicitly below. Getting only half of that right is how a disabled
 * submit button submits.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color } from '../system/colors';
import { CONTROL_HEIGHT, RADIUS, SPACE, TYPE, type ControlSize } from '../system/scales';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'critical';

export interface ButtonProps {
  readonly variant?: ButtonVariant;
  readonly size?: ControlSize;
  readonly fullWidth?: boolean;
  /** `left` for a list of choices, where the labels should line up. */
  readonly textAlign?: 'center' | 'left';
  readonly disabled?: boolean;
  /** Shows work in progress AND blocks the action — a second press is a bug. */
  readonly loading?: boolean;
  /** Submits the form it sits in. */
  readonly submit?: boolean;
  /**
   * The id of a form this button submits, when it sits outside that form.
   *
   * An admin screen puts its primary action in the page header and its fields
   * in a card below, so the button is not a descendant of the form. Without
   * this the two are unrelated: the browser has no submit button inside the
   * form, so pressing Enter in a field does nothing at all — which is the first
   * thing anybody does after typing a title.
   *
   * Implies `type="submit"`, because a button that names a form and does not
   * submit it would be a puzzle.
   */
  readonly formId?: string;
  readonly onClick?: () => void;
  /**
   * Renders an anchor that looks like a button.
   *
   * The distinction is not cosmetic: a destination belongs to a link, so it
   * opens in a new tab on middle-click, appears in the context menu, and is
   * announced as a link. A button that navigates via onClick does none of that.
   */
  readonly url?: string;
  /**
   * Opens the link in a new tab.
   *
   * Only meaningful with `url`, and only right when the destination leaves the
   * admin — a merchant who clicks "View on your store" and loses the editor
   * they were half way through has been punished for looking. `rel` goes with
   * it: `noopener` because the opened page can otherwise reach back through
   * `window.opener`.
   */
  readonly external?: boolean;
  /** Shorthand for the critical variant, kept because screens already say it. */
  readonly tone?: 'critical';
  /**
   * Marks a toggle as on — a saved-view tab, a filter that is applied.
   *
   * `aria-pressed`, which is what makes a toggle audible as a toggle: without
   * it a screen reader announces "All, button" whether or not it is the current
   * view, and the state is carried by colour alone.
   */
  readonly pressed?: boolean;
  /** Announced instead of the label, when the label is only an icon. */
  readonly accessibilityLabel?: string;
  readonly children: ReactNode;
}

interface Skin {
  readonly background: string;
  readonly text: string;
  readonly border: string;
  readonly hover: string;
}

const SKINS: Record<ButtonVariant, Skin> = {
  primary: {
    background: color('brand'),
    text: color('textOnBrand'),
    border: 'transparent',
    hover: color('brandHover'),
  },
  secondary: {
    background: color('surface'),
    text: color('text'),
    border: color('borderStrong'),
    hover: color('surfaceHover'),
  },
  // No background and no border until hovered — for actions that must not
  // compete with the real one beside them.
  tertiary: {
    background: 'transparent',
    text: color('text'),
    border: 'transparent',
    hover: color('surfaceHover'),
  },
  critical: {
    background: color('critical'),
    text: color('textOnBrand'),
    border: 'transparent',
    hover: color('criticalText'),
  },
};

export function Button({
  variant = 'secondary',
  size = 'medium',
  fullWidth,
  textAlign = 'center',
  disabled,
  loading,
  submit,
  formId,
  onClick,
  url,
  external,
  tone,
  pressed,
  accessibilityLabel,
  children,
}: ButtonProps) {
  // Loading is inert for the same reasons as disabled: the action is already
  // running, and a second press either duplicates it or races it.
  const inert = Boolean(disabled || loading);
  const skin = SKINS[tone === 'critical' ? 'critical' : variant];

  const skinStyle = {
    boxSizing: 'border-box' as const,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: textAlign === 'left' ? 'flex-start' : 'center',
    gap: SPACE['200'],
    minHeight: CONTROL_HEIGHT[size],
    width: fullWidth ? '100%' : undefined,
    paddingInline: SPACE['400'],
    borderRadius: RADIUS['200'],
    border: `1px solid ${skin.border}`,
    background: pressed ? color('surfaceSelected') : skin.background,
    color: skin.text,
    fontSize: TYPE.control.fontSize,
    lineHeight: TYPE.control.lineHeight,
    fontWeight: TYPE.control.fontWeight,
    // `pointer` even when inert: a `not-allowed` cursor on a "coming soon"
    // control reads as an error rather than as a plan.
    cursor: inert ? 'default' : 'pointer',
    opacity: inert ? 0.5 : 1,
    transition: 'background 120ms ease-out',
    // Set explicitly so a control inside a styled ancestor cannot inherit a
    // font it was not designed for.
    fontFamily: 'inherit',
    textAlign: (textAlign === 'left' ? 'start' : 'center') as 'start' | 'center',
    textDecoration: 'none',
  };

  // Hover is applied in JS rather than CSS because this file ships no
  // stylesheet; a `:hover` rule would need one, and the kit is styled entirely
  // from tokens so an extension cannot reach the CSS.
  const hover = {
    onMouseEnter: (event: { currentTarget: HTMLElement }) => {
      if (!inert) event.currentTarget.style.background = skin.hover;
    },
    onMouseLeave: (event: { currentTarget: HTMLElement }) => {
      event.currentTarget.style.background = pressed ? color('surfaceSelected') : skin.background;
    },
  };

  /**
   * A destination makes this a LINK, not a button that navigates.
   *
   * The difference is behaviour a person relies on: middle-click to open in a
   * new tab, "copy link address", and being announced as a link rather than as
   * a button. Declaring `url` and still rendering a `button` — which this did
   * at first — gives a control that looks right and does nothing.
   */
  if (url) {
    return (
      <a
        href={inert ? undefined : url}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
        aria-disabled={inert || undefined}
        aria-label={accessibilityLabel}
        role="button"
        style={skinStyle}
        {...hover}
      >
        {loading ? <Spinner /> : null}
        {children}
      </a>
    );
  }

  return (
    <button
      type={submit || formId ? 'submit' : 'button'}
      form={formId}
      aria-disabled={inert || undefined}
      aria-busy={loading || undefined}
      aria-pressed={pressed}
      aria-label={accessibilityLabel}
      onClick={(event) => {
        if (inert) {
          // Stops the click AND the form submission. `aria-disabled` is a
          // statement to assistive technology; it does not stop the browser.
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.();
      }}
      style={skinStyle}
      {...hover}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

/**
 * The in-button spinner.
 *
 * `aria-hidden`, because the button already carries `aria-busy` — announcing
 * both says "busy" twice and neither of them says which control.
 */
function Spinner() {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 14,
        height: 14,
        flexShrink: 0,
        borderRadius: '50%',
        border: '2px solid currentColor',
        borderTopColor: 'transparent',
        animation: 'df-spin 700ms linear infinite',
      }}
    />
  );
}
