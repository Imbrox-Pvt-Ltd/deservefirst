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

import { appLink } from '../components/app-link';
import { Icon, type IconName } from '../components/icons';
import type { ControlSize } from '../system/scales';

/** `plain` is words alone, in the colour of a link. */
export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'critical' | 'plain';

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
  /**
   * Something that removes. Only the primary button is filled red with it; a
   * quieter one keeps its shape and turns its words red, so a list with a
   * Remove in every row is not a column of red blocks.
   */
  readonly tone?: 'critical';
  /**
   * Marks a toggle as on — a chosen layout, a filter that is applied.
   *
   * `aria-pressed`, which is what makes a toggle audible as a toggle: without
   * it a screen reader announces "All, button" whether or not it is the current
   * view, and the state is carried by colour alone.
   */
  readonly pressed?: boolean;
  /** Announced instead of the label, when the label is only an icon. */
  readonly accessibilityLabel?: string;
  /** Before the words. Alone, it needs an `accessibilityLabel`. */
  readonly icon?: IconName;
  /** A chevron after the words: this opens something. `select` for one of a set. */
  readonly disclosure?: boolean | 'select';
  /** The menu this opens, for whoever hears the button. */
  readonly menu?: { readonly open: boolean; readonly controls: string };
  readonly children?: ReactNode;
}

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
  icon,
  disclosure,
  menu,
  children,
}: ButtonProps) {
  // Loading is inert for the same reasons as disabled: the action is already
  // running, and a second press either duplicates it or races it.
  const inert = Boolean(disabled || loading);
  const skin = tone === 'critical' && variant === 'primary' ? 'critical' : variant;
  const iconOnly = icon !== undefined && (children === undefined || children === null);
  const look = {
    /**
     * The skin is in the stylesheet, where it can answer to a pointer, a focused
     * keyboard, a phone and the frame around it. An inline style answers to none.
     */
    className: [
      'df-button',
      `df-button--${skin}`,
      `df-button--${size}`,
      tone === 'critical' && skin !== 'critical' ? 'df-button--warns' : '',
      fullWidth ? 'df-button--full' : '',
      textAlign === 'left' ? 'df-button--start' : '',
      iconOnly ? 'df-button--icon' : '',
    ].filter(Boolean).join(' '),
    title: iconOnly ? accessibilityLabel : undefined,
  };
  const content = (
    <>
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={16} outline /> : null}
      {children}
      {disclosure ? <Icon name={disclosure === 'select' ? 'chevron-select' : 'chevron-down'} size={disclosure === 'select' ? 16 : 14} /> : null}
    </>
  );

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
        {...look}
        // With both, the application follows a plain click and the browser the rest.
        onClick={onClick && !external && !inert ? appLink(url, onClick).onClick : undefined}
      >
        {content}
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
      {...(menu ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': menu.open, 'aria-controls': menu.open ? menu.controls : undefined } : {})}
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
      {...look}
    >
      {content}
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
