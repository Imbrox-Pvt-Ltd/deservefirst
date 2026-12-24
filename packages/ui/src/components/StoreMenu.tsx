'use client';

/**
 * UI · components/StoreMenu.tsx
 * The store somebody is in: its name opens their other stores, the look of the
 * admin, their account and the way out.
 *
 * Drawn at the foot of the side navigation, and on a phone at the head of Home.
 * Layer: ui.
 */

import { useState } from 'react';

import { useTranslate } from '../i18n/provider';
import { COLOR_SCHEME_LABEL_KEYS, COLOR_SCHEME_PREFERENCES } from '../theme/color-scheme';
import { useColorScheme } from '../theme/ColorSchemeProvider';
import { Icon } from './icons';
import { useMenu } from './use-menu';

export interface FrameStore {
  readonly handle: string;
  readonly name: string;
}

/** More than these are found on the page that lists them all. */
const RECENT = 5;

/** Two letters, and the number a name ends in. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return words.map((word) => word[0]!).join('').toUpperCase().slice(0, 3);
}

/** A store's picture until it has one of its own: the letters of its name. */
export function StoreAvatar({ name, small = false }: { readonly name: string; readonly small?: boolean }) {
  return (
    <span className={`df-store__avatar${small ? ' df-store__avatar--sm' : ''}`} aria-hidden="true">{initialsOf(name)}</span>
  );
}

export function StoreMenu({ store, stores, below = false, onNavigate, onSwitchStore, onSignOut }: {
  readonly store: FrameStore;
  readonly stores: readonly FrameStore[];
  /** Opens downwards, for the head of a page. */
  readonly below?: boolean;
  readonly onNavigate: (path: string) => void;
  readonly onSwitchStore: (handle: string) => void;
  readonly onSignOut: () => void;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const holder = useMenu(open, () => setOpen(false));
  const { preference, setPreference } = useColorScheme();

  const present = stores.filter((entry) => entry.handle === store.handle);
  const shown = [...present, ...stores.filter((entry) => entry.handle !== store.handle)].slice(0, RECENT);
  const choose = (act: () => void) => () => {
    setOpen(false);
    act();
  };

  return (
    <div className="df-storemenu" ref={holder}>
      <button
        type="button"
        className="df-store"
        aria-haspopup="menu"
        aria-expanded={open}
        title={store.name}
        onClick={() => setOpen((now) => !now)}
      >
        <StoreAvatar name={store.name} />
        <span className="df-store__name">{store.name}</span>
      </button>

      {open ? (
        <div className={`df-storemenu__list${below ? ' df-storemenu__list--below' : ''}`} role="menu" aria-label={store.name}>
          {shown.map((entry) => (
            <button
              key={entry.handle}
              type="button"
              role="menuitem"
              className="df-menu__item"
              aria-current={entry.handle === store.handle || undefined}
              onClick={choose(() => {
                if (entry.handle !== store.handle) onSwitchStore(entry.handle);
              })}
            >
              <StoreAvatar name={entry.name} small />
              <span className="df-storemenu__name">{entry.name}</span>
              {entry.handle === store.handle ? <span className="df-menu__tick"><Icon name="check" size={16} /></span> : null}
            </button>
          ))}
          <button type="button" role="menuitem" className="df-menu__item" onClick={choose(() => onNavigate('/'))}>
            {t('chrome.allStores')}
          </button>

          <div className="df-storemenu__label">{t('chrome.appearance')}</div>
          {COLOR_SCHEME_PREFERENCES.map((option) => (
            <button
              key={option}
              type="button"
              // Three states of one setting, and a screen reader says which is current.
              role="menuitemradio"
              aria-checked={preference === option}
              className="df-menu__item"
              // Stays open: the screen changes colour behind it, and closing at the
              // same moment hides the control that did it.
              onClick={() => setPreference(option)}
            >
              {t(COLOR_SCHEME_LABEL_KEYS[option])}
              {preference === option ? <span className="df-menu__tick"><Icon name="check" size={16} /></span> : null}
            </button>
          ))}

          <button type="button" role="menuitem" className="df-menu__item df-menu__item--group" onClick={choose(() => onNavigate('/account'))}>
            <Icon name="user" size={16} />
            {t('account.title')}
          </button>
          <button type="button" role="menuitem" className="df-menu__item" onClick={choose(onSignOut)}>
            {t('chrome.signOut')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
