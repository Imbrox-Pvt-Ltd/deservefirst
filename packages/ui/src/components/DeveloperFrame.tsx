'use client';

/**
 * UI · components/DeveloperFrame.tsx
 * The Dev Dashboard's chrome: one rounded panel at the left, no top bar, and
 * always dark.
 *
 * Dark whatever scheme the reader chose: the look is what says "you are
 * building now". The colours are written on the shell itself, so every kit part
 * inside follows without a screen asking for it, and nothing outside does.
 *
 * With one app open the panel holds that app's screens in place of the rail,
 * under the way back to all apps.
 * Layer: ui.
 */

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';

import type { NavItem, NavSection } from '../navigation';
import { useTranslate } from '../i18n/provider';
import { ToastHost } from '../kit/Toast';
import { cssVarsFor } from '../system/colors';
import { appLink } from './app-link';
import { Icon } from './icons';
import { RailRows, initialsOf } from './PartnerFrame';
import { SkipLink, CONTENT_ID } from './SkipLink';
import { StreamedContent } from './StreamedContent';
import { useMenu } from './use-menu';
import { WindowPlaceContext } from './window-title';

export interface DeveloperFrameProps {
  readonly brandName: string;
  readonly sections: readonly NavSection[];
  readonly pathname: string;
  /** Where the wordmark leads. */
  readonly root: string;
  readonly organisation: { readonly id: string; readonly name: string };
  readonly organisations: readonly { readonly id: string; readonly name: string }[];
  readonly accountName?: string;
  /** The app somebody is inside, with its own rows and the way back to all. */
  readonly app?: {
    readonly name: string;
    readonly back: { readonly label: string; readonly path: string };
    readonly items: readonly NavItem[];
  };
  readonly onNavigate: (path: string) => void;
  readonly onSwitchOrganisation: (id: string) => void;
  readonly onSignOut: () => void;
  readonly children: ReactNode;
}

/** The dark scheme, moved to the near-black green of this surface. */
const COLORS = {
  ...cssVarsFor('dark'),
  '--df-bg': '#0c0f0d',
  '--df-sheet': '#0c0f0d',
  '--df-surface': '#191d1c',
  '--df-surface-secondary': '#202524',
  '--df-surface-hover': '#232827',
  '--df-surface-selected': '#2a302e',
  '--df-text': '#ffffff',
  '--df-text-secondary': '#aab2af',
  '--df-border': '#2b312f',
  '--df-primary': '#f0fff5',
  '--df-primary-hover': '#ffffff',
  '--df-text-on-primary': '#0c0f0d',
  '--df-fill': '#191d1c',
  '--df-fill-hover': '#232827',
  '--df-focus-ring': '#8ab4fb',
} as CSSProperties;

export function DeveloperFrame({
  brandName,
  sections,
  pathname,
  root,
  organisation,
  organisations,
  accountName,
  app,
  onNavigate,
  onSwitchOrganisation,
  onSignOut,
  children,
}: DeveloperFrameProps) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const holder = useMenu(open, () => setOpen(false));
  const place = useMemo(() => ({ brand: brandName, place: organisation.name }), [brandName, organisation.name]);
  const foot = sections.filter((section) => section.id === 'admin');
  // An app's first row prefixes the others, so it is lit on itself alone.
  const rows: readonly NavSection[] = app
    ? [{ id: 'primary', label: null, items: app.items }]
    : sections.filter((section) => section.id !== 'admin');

  return (
    <div className="dfd-shell" style={COLORS}>
      <SkipLink />
      <ToastHost />
      <div className="dfd-panel">
        <a className="dfd-brand" {...appLink(root, () => onNavigate(root))}>
          <span className="dfd-brand__mark" aria-hidden="true">{brandName.slice(0, 1).toUpperCase()}</span>
          <span className="dfd-brand__name">{brandName.toLowerCase()} dev</span>
        </a>

        <nav className={`dfp-nav${app ? ' dfd-nav--app' : ''}`} aria-label={t('chrome.navDeveloper')}>
          {app ? (
            <a
              className="dfd-app"
              aria-label={app.back.label}
              {...appLink(app.back.path, () => onNavigate(app.back.path))}
            >
              <Icon name="chevron-left" size={16} />
              <span className="dfd-tile" aria-hidden="true"><Icon name="apps" size={16} outline /></span>
              <span className="dfp-navrow__label">{app.name}</span>
            </a>
          ) : null}
          <RailRows
            sections={rows}
            pathname={pathname}
            root={app ? app.items[0]!.path : root}
            outline
            onNavigate={onNavigate}
          />
        </nav>

        <div className="dfd-foot">
          <nav className="dfp-nav" aria-label={t('chrome.navOrganization')}>
            <RailRows sections={foot} pathname={pathname} root={root} outline onNavigate={onNavigate} />
          </nav>
          <div className="dfd-account" ref={holder}>
            <button
              type="button"
              className="dfp-navrow"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen((was) => !was)}
            >
              <span className="dfd-initials" aria-hidden="true">{initialsOf(organisation.name)}</span>
              <span className="dfp-navrow__label">{organisation.name}</span>
            </button>
            {open ? (
              <div className="dfd-account__list" role="menu">
                {accountName ? <div className="dfd-account__who">{accountName}</div> : null}
                {organisations.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={entry.id === organisation.id}
                    className="dfp-navrow"
                    onClick={() => {
                      setOpen(false);
                      if (entry.id !== organisation.id) onSwitchOrganisation(entry.id);
                    }}
                  >
                    <span className="dfd-initials" aria-hidden="true">{initialsOf(entry.name)}</span>
                    <span className="dfp-navrow__label">{entry.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  className="dfp-navrow dfd-account__out"
                  onClick={() => {
                    setOpen(false);
                    onSignOut();
                  }}
                >
                  {t('chrome.signOut')}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <main className="dfp-main dfd-main" id={CONTENT_ID} tabIndex={-1}>
        <WindowPlaceContext.Provider value={place}>
          <StreamedContent>{children}</StreamedContent>
        </WindowPlaceContext.Provider>
      </main>
    </div>
  );
}
