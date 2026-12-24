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
 * centred search, a bell and an account block at the right, and a rail split
 * into an unlabelled primary group and an "Admin" group holding the things you
 * do to the organisation itself. Bending one component into both would mean a
 * `variant` prop threaded through every line of chrome, and the first person to
 * change the store bar would silently change the partner bar too.
 *
 * The measurements are taken from the reference capture rather than guessed:
 * 56px bar, 240px rail, 28px rows inset 8px, a 4px selected accent flush with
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
import { navSectionTitleId } from './rail-sections';
import { StreamedContent } from './StreamedContent';
import { WindowPlaceContext } from './window-title';
import { ToastHost } from '../kit/Toast';
import { useTranslate } from '../i18n/provider';
import type { NavSection } from '../navigation';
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
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return words
    .map((word) => word[0]!)
    .join('')
    .toUpperCase()
    .slice(0, 2);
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
  searchTerm = '',
  onNavigate,
  onSearch,
  onSwitchOrganisation,
  onSignOut,
  children,
}: PartnerFrameProps) {
  const [menuOpen, setMenuOpen] = useState(false);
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
          <button type="button" className="dfp-brand" onClick={() => onNavigate(`/partners/${organisation.id}`)}>
            <span className="dfp-brand__mark" aria-hidden="true">
              {brandName.slice(0, 1).toUpperCase()}
            </span>
            <span className="dfp-brand__name">{brandName}</span>
            <span className="dfp-brand__suffix">{t('partner.list.partner.plural')}</span>
          </button>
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
                <Icon name="search" size={16} />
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

          <div className="dfp-accountmenu">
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
              <>
                <div className="dfp-accountmenu__scrim" onClick={() => setMenuOpen(false)} />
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
              </>
            ) : null}
          </div>
        </div>
      </header>

      <div className="dfp-body">
        <nav className="dfp-nav" aria-label={t('chrome.navPartner')}>
          {sections.map((section) => (
            /** A named section is a group, named by its heading — see `AdminFrame` (**B82-016**). */
            <div
              className="dfp-nav__section"
              key={section.id}
              {...(section.label
                ? { role: 'group', 'aria-labelledby': navSectionTitleId(section.id) }
                : {})}
            >
              {section.label ? (
                /**
                 * A heading, not a styled div (**B82-016**).
                 *
                 * This frame never drew the heading as a dead button — that was
                 * `AdminFrame`'s half of the bug — but a `<div>` is not much
                 * better: it named the group to a sighted reader and to nobody
                 * else. As a heading with an id the section points at, it names
                 * the group to both, and the two rails now agree on one shape.
                 */
                <h2 className="dfp-nav__title" id={navSectionTitleId(section.id)}>
                  {section.labelKey ? t(section.labelKey) : section.label}
                </h2>
              ) : null}
              {section.items.map((item) => {
                const path = stripQuery(item.path);
                /**
                 * Selected on the row's own path AND on anything beneath it.
                 *
                 * An exact match meant every app detail page — versions,
                 * functions, API health — rendered with nothing selected, so
                 * three clicks into a build surface the rail stopped saying
                 * where you were.
                 *
                 * The root is excluded from the prefix test because it prefixes
                 * every path in the shell: Overview would otherwise be lit on
                 * every screen, which is the same bug the store admin's `Home`
                 * has a guard for.
                 */
                const isRoot = path === root;
                const selected =
                  pathname === path || (!isRoot && pathname.startsWith(`${path}/`));
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`dfp-navrow${selected ? ' dfp-navrow--selected' : ''}`}
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => onNavigate(item.path)}
                  >
                    <span className="dfp-navrow__icon" aria-hidden="true">
                      {isIconName(item.icon) ? <Icon name={item.icon} size={18} outline /> : null}
                    </span>
                    <span className="dfp-navrow__label">
                      {item.labelKey ? t(item.labelKey) : item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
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
