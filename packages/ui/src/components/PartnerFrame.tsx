'use client';

/**
 * UI · components/PartnerFrame.tsx
 * The partner dashboard's chrome: a light top bar, a grouped rail, a content
 * pane.
 *
 * A second frame rather than a prop on `AdminFrame`, because the two surfaces
 * genuinely are two shells. The store admin is a dark full-width bar with the
 * search inside it, a store switcher, and a settings gear pinned to the bottom
 * of the rail. The partner dashboard is white on grey: wordmark over the rail,
 * centred search, an account block at the right, and a rail with the work at
 * the top and the organisation and the Dev Dashboard at its foot. Bending one component into both would mean a
 * `variant` prop threaded through every line of chrome, and the first person to
 * change the store bar would silently change the partner bar too.
 *
 * The measurements are taken from the reference capture rather than guessed:
 * 56px bar, 240px rail, 28px rows inset 8px, a 3px selected accent flush with
 * the rail's outer edge. Those numbers are what "matches at a glance" is made
 * of — a 32px row in a 240px rail is a different product.
 *
 * Everything INSIDE the content pane is kit components. This draws chrome only,
 * and it draws it once so no partner screen can drift from it.
 * Layer: ui.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { CONTENT_ID, SkipLink } from './SkipLink';
import { Icon, isIconName } from './icons';
import { appLink } from './app-link';
import { StreamedContent } from './StreamedContent';
import { useMenu } from './use-menu';
import { WindowPlaceContext } from './window-title';
import { ToastHost } from '../kit/Toast';
import { useTranslate } from '../i18n/provider';
import type { NavItem, NavSection } from '../navigation';
import {
  COLOR_SCHEME_LABEL_KEYS,
  COLOR_SCHEME_PREFERENCES,
  type ColorSchemePreference,
} from '../theme/color-scheme';
import { useColorScheme } from '../theme/ColorSchemeProvider';

export interface PartnerFrameOrganisation {
  readonly id: string;
  readonly name: string;
}

export interface PartnerFrameProps {
  readonly brandName: string;
  readonly sections: readonly NavSection[];
  readonly pathname: string;
  /** The organisation being worked inside. */
  readonly organisation: PartnerFrameOrganisation;
  /** Every organisation this person holds a seat at, for the switcher. */
  readonly organisations: readonly PartnerFrameOrganisation[];
  /** Shown under the organisation name, as the reference shows the person. */
  readonly accountName?: string;
  readonly notificationCount?: number;
  /**
   * Optional, and the bell follows it (**B82-016**).
   *
   * Exactly the rule `onSearch` below already states, applied to the other dead
   * control in this bar: no handler, no bell. It shipped as a handler-less
   * button, and `notificationCount` was never passed by either shell — so it
   * was a button that did nothing and said nothing it could have said.
   */
  readonly onNotifications?: () => void;
  /** The app somebody is inside, with its own rows and the way back to all. As in the Dev Dashboard. */
  readonly app?: {
    readonly name: string;
    readonly back: { readonly label: string; readonly path: string };
    readonly items: readonly NavItem[];
  };
  readonly searchTerm?: string;
  readonly onNavigate: (path: string) => void;
  /**
   * Optional: the bar draws a search field only when something is listening.
   *
   * Both shells passed `() => {}` and rendered a full-width search box that did
   * nothing when typed into — the most prominent dead control on the screen
   * (R5). No handler, no box.
   */
  readonly onSearch?: (term: string) => void;
  readonly onSwitchOrganisation: (id: string) => void;
  readonly onSignOut: () => void;
  readonly children: ReactNode;
}

/** Two letters, as the reference renders the account avatar. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return words
    .map((word) => word[0]!)
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

interface RailRowsProps {
  readonly sections: readonly NavSection[];
  readonly pathname: string;
  /** Prefixes every address in the shell, so it is lit on itself alone. */
  readonly root: string;
  /** Hairline icons, for the developer's panel. */
  readonly outline?: boolean;
  readonly onNavigate: (path: string) => void;
}

/**
 * The rows of a rail, for the partner's frame and the developer's.
 *
 * One row is lit: the one whose address is nearest to the open one, so a page
 * under a row keeps that row. A row shows what is under it while one of them is
 * open, and always when its own screen is in the other shell: there is no
 * moment at which its rows would come up by themselves.
 */
export function RailRows({ sections, pathname, root, outline = false, onNavigate }: RailRowsProps) {
  const t = useTranslate();
  const lit = sections
    .flatMap((section) => section.items.flatMap((item) => [item, ...(item.children ?? [])]))
    .map((item) => stripQuery(item.path))
    .filter((path) => pathname === path || (path !== root && pathname.startsWith(`${path}/`)))
    .sort((a, b) => b.length - a.length)[0];
  const row = (item: Omit<NavItem, 'children'>, selected: boolean, kind = '') => (
    <a
      key={item.id}
      className={`dfp-navrow${kind}${selected ? ' dfp-navrow--selected' : ''}`}
      aria-current={selected ? 'page' : undefined}
      {...appLink(item.path, () => onNavigate(item.path))}
    >
      <span className="dfp-navrow__icon" aria-hidden="true">
        {!kind.includes('--child') && isIconName(item.icon) ? <Icon name={item.icon} size={20} outline={outline} /> : null}
      </span>
      <span className="dfp-navrow__label">{item.labelKey ? t(item.labelKey) : item.label}</span>
    </a>
  );

  return sections.map((section) => (
    <div className={`dfp-nav__section dfp-nav__section--${section.id}`} key={section.id}>
      {section.items.map((item) => {
        const under = item.children ?? [];
        const inside = under.some((child) => stripQuery(child.path) === lit);
        const own = stripQuery(item.path) === lit;
        const elsewhere = !item.path.startsWith(root);
        if (under.length === 0 || !(inside || own || elsewhere)) return row(item, own);
        return (
          <div className="dfp-nav__group" key={item.id}>
            {row(item, own && !inside, inside ? ' dfp-navrow--open' : '')}
            {under.map((child) => row(child, stripQuery(child.path) === lit, ' dfp-navrow--child'))}
          </div>
        );
      })}
    </div>
  ));
}

/** Nav paths may carry a default query; match on the path. */
function stripQuery(path: string): string {
  const at = path.indexOf('?');
  return at === -1 ? path : path.slice(0, at);
}

export function PartnerFrame({
  brandName,
  sections,
  pathname,
  organisation,
  organisations,
  accountName,
  notificationCount = 0,
  onNotifications,
  app,
  searchTerm = '',
  onNavigate,
  onSearch,
  onSwitchOrganisation,
  onSignOut,
  children,
}: PartnerFrameProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useMenu(menuOpen, () => setMenuOpen(false));
  // The partner rail's words, same render edge as the store admin's
  // (**B70-004**) — three shells behaving three ways is how one of them stays
  // English after the others are fixed.
  const t = useTranslate();
  const [term, setTerm] = useState(searchTerm);
  const { preference, setPreference } = useColorScheme();
  const place = useMemo(() => ({ brand: brandName, place: organisation.name }), [brandName, organisation.name]);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setTerm(searchTerm), [searchTerm]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const root = `/partners/${organisation.id}`;

  return (
    <div className="dfp-shell">
      <SkipLink />
      <ToastHost />
      <header className="dfp-topbar">
        {/* Sized to the rail so the wordmark and the rail share an edge, which
            is what makes the bar read as one frame rather than two strips. */}
        <div className="dfp-topbar__brand">
          <a className="dfp-brand" {...appLink(root, () => onNavigate(root))}>
            <span className="dfp-brand__mark" aria-hidden="true">
              {brandName.slice(0, 1).toUpperCase()}
            </span>
            <span className="dfp-brand__name">{brandName}</span>
            <span className="dfp-brand__suffix">{t('partner.list.partner.plural')}</span>
          </a>
        </div>

        <div className="dfp-topbar__center">
          {onSearch ? (
            <form
              className="dfp-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                onSearch(term);
              }}
            >
              <span className="dfp-search__icon" aria-hidden="true">
                <Icon name="search" size={20} />
              </span>
              <input
                ref={searchRef}
                className="dfp-search__input"
                type="search"
                value={term}
                placeholder={t('chrome.search')}
                aria-label={t('chrome.search')}
                onChange={(event) => setTerm(event.target.value)}
              />
            </form>
          ) : null}
        </div>

        <div className="dfp-topbar__account">
          {onNotifications ? (
            <button
              type="button"
              className="dfp-iconbutton"
              aria-label={t('chrome.notifications')}
              onClick={onNotifications}
            >
              <Icon name="bell" size={20} />
              {notificationCount > 0 ? (
                <span className="dfp-badge" aria-label={t('chrome.unread', { count: notificationCount })}>
                  {notificationCount > 9 ? '9+' : notificationCount}
                </span>
              ) : null}
            </button>
          ) : null}

          <div className="dfp-accountmenu" ref={menu}>
            <button
              type="button"
              className="dfp-account"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="dfp-account__avatar" aria-hidden="true">
                {initialsOf(organisation.name)}
              </span>
              {/* Two lines, as the reference shows them: the organisation you
                  are working inside, and underneath, who you are inside it. */}
              <span className="dfp-account__text">
                <span className="dfp-account__org">{organisation.name}</span>
                {accountName ? <span className="dfp-account__person">{accountName}</span> : null}
              </span>
            </button>

            {menuOpen ? (
              <div className="dfp-accountmenu__list" role="menu">
                <div className="dfp-accountmenu__label">{t('chrome.organizations')}</div>
                {organisations.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="menuitem"
                    className="dfp-accountmenu__item"
                    aria-current={entry.id === organisation.id}
                    onClick={() => {
                      setMenuOpen(false);
                      onSwitchOrganisation(entry.id);
                    }}
                  >
                    <span className="dfp-account__avatar dfp-account__avatar--sm" aria-hidden="true">
                      {initialsOf(entry.name)}
                    </span>
                    {entry.name}
                  </button>
                ))}

                <div className="dfp-accountmenu__divider" />
                <div className="dfp-accountmenu__label">{t('chrome.appearance')}</div>
                {COLOR_SCHEME_PREFERENCES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="menuitemradio"
                    aria-checked={preference === option}
                    className="dfp-accountmenu__item"
                    // Stays open on purpose: the screen changes colour behind
                    // it, and closing at the same moment hides the control
                    // that did it.
                    onClick={() => setPreference(option)}
                  >
                    {t(COLOR_SCHEME_LABEL_KEYS[option])}
                    {preference === option ? (
                      <span className="dfp-accountmenu__check" aria-hidden="true">
                        ✓
                      </span>
                    ) : null}
                  </button>
                ))}

                <div className="dfp-accountmenu__divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="dfp-accountmenu__item"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                >
                  {t('chrome.signOut')}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="dfp-body">
        <nav className="dfp-nav" aria-label={t('chrome.navPartner')}>
          {app ? (
            <>
              <a className="dfp-back" {...appLink(app.back.path, () => onNavigate(app.back.path))}>
                <Icon name="chevron-left" size={16} />
                {app.back.label}
              </a>
              <p className="dfp-appname">{app.name}</p>
            </>
          ) : null}
          <RailRows
            sections={app ? [{ id: 'primary', label: null, items: app.items }] : sections}
            pathname={pathname}
            root={root}
            onNavigate={onNavigate}
          />
        </nav>

        <main className="dfp-main" id={CONTENT_ID} tabIndex={-1}>
          <WindowPlaceContext.Provider value={place}>
            <StreamedContent>{children}</StreamedContent>
          </WindowPlaceContext.Provider>
        </main>
      </div>
    </div>
  );
}
