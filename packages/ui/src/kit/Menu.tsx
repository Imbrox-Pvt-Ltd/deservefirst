'use client';

/**
 * UI · kit/Menu.tsx
 * A button that opens a short list of actions.
 *
 * The keyboard, the focus and the way it closes are `use-menu`'s, the same as
 * for the menus of the frame. What removes something stands last and is red,
 * whatever order the screen named it in: the end of a list is where a pointer
 * overshoots least.
 * Layer: ui.
 */

import { useId, useState } from 'react';

import { Icon, type IconName } from '../components/icons';
import { useMenu } from '../components/use-menu';
import { Button } from './Button';

export interface MenuAction {
  readonly content: string;
  readonly onAction?: () => void;
  readonly url?: string;
  /** Opens in a new tab. */
  readonly external?: boolean;
  readonly disabled?: boolean;
  readonly destructive?: boolean;
  readonly icon?: IconName;
  /** Which of a set is the present one. Draws a tick and says so. */
  readonly selected?: boolean;
  /** Draws a line above it. */
  readonly startsGroup?: boolean;
  /** Submits this form, as a button with `formId` does. */
  readonly formId?: string;
}

export interface MenuProps {
  /** The words on the button, or its name when it shows an icon alone. */
  readonly label: string;
  readonly icon?: IconName;
  /** Draws the icon without the words. */
  readonly iconOnly?: boolean;
  readonly variant?: 'secondary' | 'tertiary';
  readonly size?: 'slim' | 'medium';
  readonly disabled?: boolean;
  /** Which edge of the button the list keeps to. */
  readonly align?: 'start' | 'end';
  readonly items: readonly MenuAction[];
  /** Open from the start, for a choice somebody has just asked to make. */
  readonly startsOpen?: boolean;
  /** Closed without a choice. */
  readonly onDismiss?: () => void;
}

export function Menu({
  label, icon, iconOnly, variant = 'secondary', size = 'medium', disabled, align = 'start', items, startsOpen = false, onDismiss,
}: MenuProps) {
  const [open, setOpen] = useState(startsOpen);
  const holder = useMenu(open, () => {
    setOpen(false);
    onDismiss?.();
  });
  const id = useId();
  const ordered = [...items.filter((item) => !item.destructive), ...items.filter((item) => item.destructive)];

  /** Gives the focus back first, so what the action opens can take it. */
  const choose = (item: MenuAction) => {
    setOpen(false);
    holder.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
    item.onAction?.();
  };

  return (
    <div className="df-menu" ref={holder}>
      <Button
        variant={variant}
        size={size}
        icon={icon}
        disabled={disabled}
        disclosure={!iconOnly}
        accessibilityLabel={iconOnly ? label : undefined}
        menu={{ open, controls: id }}
        onClick={() => setOpen((now) => !now)}
      >
        {iconOnly ? null : label}
      </Button>
      {open ? (
        <div id={id} role="menu" aria-label={label} className={`df-menu__list${align === 'end' ? ' df-menu__list--end' : ''}`}>
          {ordered.map((item, at) => {
            const shared = {
              role: item.selected === undefined ? 'menuitem' : 'menuitemradio',
              'aria-checked': item.selected,
              'aria-disabled': item.disabled || undefined,
              className: [
                'df-menu__item',
                item.destructive ? 'df-menu__item--critical' : '',
                item.startsGroup ? 'df-menu__item--group' : '',
              ].filter(Boolean).join(' '),
            };
            const words = (
              <>
                {item.icon ? <Icon name={item.icon} size={16} outline /> : null}
                <span>{item.content}</span>
                {item.selected ? <span className="df-menu__tick"><Icon name="check" size={16} /></span> : null}
              </>
            );
            return item.url && !item.disabled ? (
              <a
                key={at}
                {...shared}
                href={item.url}
                {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                onClick={() => choose(item)}
              >
                {words}
              </a>
            ) : (
              <button
                key={at}
                {...shared}
                type={item.formId ? 'submit' : 'button'}
                form={item.formId}
                onClick={(event) => {
                  if (item.disabled) return event.preventDefault();
                  // The form hears the press only while the button is on the page.
                  if (item.formId) setTimeout(() => choose(item));
                  else choose(item);
                }}
              >
                {words}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
