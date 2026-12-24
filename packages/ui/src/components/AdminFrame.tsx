'use client';

/**
 * UI · components/AdminFrame.tsx
 * The admin chrome: top bar, left navigation, content pane. Modelled directly on
 * the captured reference admin — a dark full-width bar with the brand at the
 * left, a centred search, and the account cluster at the right; below it a
 * light navigation rail whose sub-items appear beneath the open section.
 *
 * This is deliberately not built from the design system's Frame/TopBar. Those
 * render a light bar with the search inside the navigation column, which is a
 * different layout, not a different theme — no amount of token overriding gets
 * from one to the other. Everything INSIDE the content pane is still design
 * system components; only the chrome is drawn here, and it is drawn once so no
 * screen can drift from it.
 * Layer: ui.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { appLink } from './app-link';
import { Icon, isIconName } from './icons';
import { navSectionTitleId, railSections } from './rail-sections';
import { StreamedContent } from './StreamedContent';
import { useMenu } from './use-menu';
import { ToastHost } from '../kit/Toast';
import { useTranslate } from '../i18n/provider';
import type { NavSection } from '../navigation';
import {
  COLOR_SCHEME_LABEL_KEYS,
  COLOR_SCHEME_PREFERENCES,
  type ColorSchemePreference,
} from '../theme/color-scheme';
import { useColorScheme } from '../theme/ColorSchemeProvider';

/**
 * "System" first, because it is the default and the one most people should
 * leave alone — it follows the machine, including when the machine changes.
 */
export interface AdminFrameStore {
  readonly handle: string;
  readonly name: string;
}

/**
 * One creatable record in the Add menu.
 *
 * The frame is handed a resolved list rather than reading one: what a store can
 * create is `apps/web`'s `CREATE_FORMS` table, and the kit cannot import from an
 * application. The caller filters by permission before passing it, so an entry
 * appearing here is one the seat may actually create.
 */
export interface AdminFrameCreateOption {
  readonly id: string;
  /** English fallback, as `NavItem.label`. */
  readonly label: string;
  /** Catalogue key, resolved here at the render edge, as `NavItem.labelKey`. */
  readonly labelKey?: string;
  readonly path: string;
}

export interface AdminFrameProps {
  readonly brandName: string;
  /** Small pill beside the wordmark — the reference shows its release train. */
  readonly release?: string;
  readonly sections: readonly NavSection[];
  /** Unread things behind a row, by the row's id. Shown on the parent while it is closed. */
  readonly counts?: Readonly<Record<string, number>>;
  /** Said above the rows, for a menu that could not be read. */
  readonly navNotice?: ReactNode;
  /** Where Settings goes. Absent draws no row: a shell without any has no such place. */
  readonly settingsPath?: string;
  readonly settingsSelected?: boolean;
  /**
   * What the Add row offers. Empty or absent renders no row at all — the
   * reference pins Add above Settings, but a create menu with nothing in it is
   * worse than no menu, and that is the one case where matching the reference
   * layout would mean shipping a dead control.
   */
  readonly createOptions?: readonly AdminFrameCreateOption[];
  readonly pathname: string;
  /** Where the brand goes. The store's own root unless a shell has no store. */
  readonly homePath?: string;
  readonly store: AdminFrameStore;
  readonly stores: readonly AdminFrameStore[];
  readonly notificationCount?: number;
  readonly searchTerm?: string;
  readonly onNavigate: (path: string) => void;
  readonly onSearch: (term: string) => void;
  readonly onSwitchStore: (handle: string) => void;
  readonly onSignOut: () => void;
  /**
   * The three top-bar affordances the reference draws, each drawn here only
   * when it can act (**B82-016**).
   *
   * The reference bar carries a "View as" pill, an assistant glyph and a
   * notification bell. All three shipped as `<button type="button">` with no
   * handler: focusable, announced as buttons, inert. That is the same dead
   * control `createOptions` above already refuses to draw, and this is that
   * rule applied to the bar instead of the rail — the one place the kit is
   * allowed to diverge from the reference layout.
   *
   * Optional, so no shell changes to keep compiling, and a pod that wires
   * notifications passes `onNotifications` and the bell returns with no edit
   * here. Absent is not "hidden forever"; it is "not yet real".
   */
  readonly onViewAs?: () => void;
  readonly onAssistant?: () => void;
  readonly onNotifications?: () => void;
  readonly children: ReactNode;
}

/** Two letters, as the reference renders the store avatar. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  // "My Store 3" → "MS3" in the reference: first letters, then a trailing digit
  // if the name ends in one. Names are merchant-chosen and often numbered.
  const letters = words.map((word) => word[0]!).join('').toUpperCase();
  return letters.slice(0, 3);
}

export function AdminFrame({
  brandName,
  release,
  sections,
  counts = {},
  navNotice,
  settingsPath,
  settingsSelected = false,
  createOptions = [],
  pathname,
  homePath,
  store,
  stores,
  notificationCount = 0,
  searchTerm = '',
  onNavigate,
  onSearch,
  onSwitchStore,
  onSignOut,
  onViewAs,
  onAssistant,
  onNotifications,
  children,
}: AdminFrameProps) {
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const storeMenu = useMenu(storeMenuOpen, () => setStoreMenuOpen(false));
  const addMenu = useMenu(addMenuOpen, () => setAddMenuOpen(false));
  // On a narrow screen the rail is a drawer; on a wide one this changes nothing.
  const [railOpen, setRailOpen] = useState(false);
  const railRef = useRef<HTMLElement>(null);
  const railButtonRef = useRef<HTMLButtonElement>(null);
  const { preference, setPreference } = useColorScheme();

  /**
   * The rail's words, in the reader's language (**B70-004**).
   *
   * Navigation entries are DATA — declared in `navigation.ts` and in module
   * manifests, neither of which has a translator or should have one — so this
   * is the render edge where the key becomes a sentence. Falling back to the
   * declared English rather than to the key itself is deliberate: a module
   * written before `labelKey` existed shows `Discounts`, which is merely
   * untranslated, where showing `nav.store.discounts` would be broken.
   */
  const t = useTranslate();
  const words = (entry: { label: string; labelKey?: string }) =>
    entry.labelKey ? t(entry.labelKey) : entry.label;
  const [term, setTerm] = useState(searchTerm);
  const searchRef = useRef<HTMLInputElement>(null);

  // The reference binds ⌘K / Ctrl-K to the search field, and the bar advertises
  // the shortcut — showing a shortcut that does nothing is worse than showing none.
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

  // Arriving anywhere is the end of using the drawer.
  useEffect(() => setRailOpen(false), [pathname]);

  useEffect(() => {
    if (!railOpen) return undefined;
    railRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setRailOpen(false);
      railButtonRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [railOpen]);

  // Reflects an externally-changed term (back/forward, or a link carrying a
  // query) without fighting the user while they type.
  useEffect(() => setTerm(searchTerm), [searchTerm]);

  const isSelected = useCallback((path: string) => pathname === stripQuery(path), [pathname]);

  const storeRoot = homePath ?? `/store/${store.handle}`;

  const isWithin = useCallback(
    (path: string) => {
      const base = stripQuery(path);
      if (pathname === base) return true;
      // Home is the store root, which prefixes every other path — a prefix test
      // would light it up on every screen in the admin.
      if (base === storeRoot) return false;
      return pathname.startsWith(`${base}/`);
    },
    [pathname, storeRoot],
  );

  /** A row is current on its own screens and on those opened from them. */
  const isCurrent = (row: { path: string; alsoAt?: readonly string[] }) =>
    [row.path, ...(row.alsoAt ?? [])].some(isWithin);

  /** Of several such rows, one inside another, only the nearest: a list, not the list of lists. */
  const nearestOf = <Row extends { readonly path: string; readonly alsoAt?: readonly string[] }>(rows: readonly Row[]) =>
    rows.filter(isCurrent).reduce<Row | null>((best, row) => (best && best.path.length >= row.path.length ? best : row), null);

  return (
    <div className="df-shell">
      <ToastHost />
      <header className="df-topbar">
        <div className="df-topbar__brand">
          <button
            type="button"
            ref={railButtonRef}
            className="df-iconbutton df-menubutton"
            aria-label={t(railOpen ? 'chrome.closeMenu' : 'chrome.openMenu')}
            aria-expanded={railOpen}
            aria-controls="df-rail"
            onClick={() => setRailOpen((open) => !open)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
          <a className="df-brand" {...appLink(storeRoot, () => onNavigate(storeRoot))}>
            <span className="df-brand__mark" aria-hidden="true">
              {brandName.slice(0, 1).toUpperCase()}
            </span>
            <span className="df-brand__name">{brandName}</span>
          </a>
          {release ? <span className="df-brand__release">{release}</span> : null}
        </div>

        <div className="df-topbar__center">
          <form
            className="df-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              onSearch(term);
            }}
          >
            <span className="df-search__icon">
              <Icon name="search" size={16} />
            </span>
            <input
              ref={searchRef}
              className="df-search__input"
              type="search"
              value={term}
              placeholder={t('chrome.search')}
              aria-label={t('chrome.search')}
              onChange={(event) => setTerm(event.target.value)}
            />
            <span className="df-search__shortcut" aria-hidden="true">
              <kbd>⌘</kbd>
              <kbd>K</kbd>
            </span>
          </form>

          {onViewAs ? (
            <button type="button" className="df-topbar__pill" onClick={onViewAs}>
              <Icon name="view" size={16} />
              <span>{t('chrome.viewAs')}</span>
            </button>
          ) : null}
        </div>

        <div className="df-topbar__account">
          {onAssistant ? (
            <button
              type="button"
              className="df-iconbutton"
              aria-label={t('chrome.assistant')}
              onClick={onAssistant}
            >
              <Icon name="assistant" size={20} />
            </button>
          ) : null}

          {onNotifications ? (
            <button
              type="button"
              className="df-iconbutton"
              aria-label={t('chrome.notifications')}
              onClick={onNotifications}
            >
              <Icon name="bell" size={20} />
              {notificationCount > 0 ? (
                <span className="df-badge" aria-label={t('chrome.unread', { count: notificationCount })}>
                  {notificationCount > 9 ? '9+' : notificationCount}
                </span>
              ) : null}
            </button>
          ) : null}

          <div className="df-storemenu" ref={storeMenu}>
            <button
              type="button"
              className="df-store"
              aria-haspopup="menu"
              aria-expanded={storeMenuOpen}
              onClick={() => setStoreMenuOpen((open) => !open)}
            >
              <span className="df-store__avatar">{initialsOf(store.name)}</span>
              <span className="df-store__name">{store.name}</span>
            </button>

            {storeMenuOpen ? (
                <div className="df-storemenu__list" role="menu">
                  {stores.map((entry) => (
                    <button
                      key={entry.handle}
                      type="button"
                      role="menuitem"
                      className="df-storemenu__item"
                      aria-current={entry.handle === store.handle}
                      onClick={() => {
                        setStoreMenuOpen(false);
                        onSwitchStore(entry.handle);
                      }}
                    >
                      <span className="df-store__avatar df-store__avatar--sm">
                        {initialsOf(entry.name)}
                      </span>
                      {entry.name}
                    </button>
                  ))}
                  <div className="df-storemenu__divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="df-storemenu__item"
                    onClick={() => {
                      setStoreMenuOpen(false);
                      onNavigate('/');
                    }}
                  >
                    {t('chrome.allStores')}
                  </button>

                  <div className="df-storemenu__divider" />
                  <div className="df-storemenu__label">{t('chrome.appearance')}</div>
                  {COLOR_SCHEME_PREFERENCES.map((option) => (
                    <button
                      key={option}
                      type="button"
                      /**
                       * `menuitemradio`, not `menuitem`: these are three states
                       * of one setting, and a screen reader should say which is
                       * current rather than read three unrelated commands.
                       */
                      role="menuitemradio"
                      aria-checked={preference === option}
                      className="df-storemenu__item"
                      /**
                       * The menu deliberately stays open. The whole screen
                       * changes colour behind it, and closing at the same
                       * moment hides the control that did it — which is what
                       * makes a theme picker feel like it did something else.
                       */
                      onClick={() => setPreference(option)}
                    >
                      {t(COLOR_SCHEME_LABEL_KEYS[option])}
                      {preference === option ? (
                        <span className="df-storemenu__check" aria-hidden="true">
                          ✓
                        </span>
                      ) : null}
                    </button>
                  ))}
                  <div className="df-storemenu__divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="df-storemenu__item"
                    onClick={() => {
                      setStoreMenuOpen(false);
                      onNavigate('/account');
                    }}
                  >
                    {t('account.title')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="df-storemenu__item"
                    onClick={() => {
                      setStoreMenuOpen(false);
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

      <div className="df-body">
        {railOpen ? <div className="df-nav__scrim" onClick={() => setRailOpen(false)} /> : null}
        <nav
          id="df-rail"
          ref={railRef}
          className={railOpen ? 'df-nav df-nav--open' : 'df-nav'}
          aria-label={t('chrome.navMain')}
        >
          <div className="df-nav__scroll">
            {navNotice ? <div role="status" style={{ padding: 12 }}>{navNotice}</div> : null}
            {railSections(sections).map((section) => (
              /**
               * A named section is a GROUP, named by its heading (**B82-016**).
               *
               * `role="group"` with `aria-labelledby` is what makes the heading
               * do the one job it has: a screen reader entering these rows is
               * told which group they belong to. Without it the heading was
               * decoration — the rows below it carried no relationship to the
               * word above them, in either frame.
               *
               * Only when there IS a heading. An anonymous group announces
               * "group" and nothing else, which is noise, so the unlabelled
               * section stays a plain div.
               */
              <div
                className="df-nav__section"
                key={section.id}
                {...(section.label
                  ? { role: 'group', 'aria-labelledby': navSectionTitleId(section.id) }
                  : {})}
              >
                {section.label ? (
                  /**
                   * A heading, not a button (**B82-016**).
                   *
                   * This was `<button type="button">` carrying a chevron and no
                   * `onClick`: focusable, announced as "Sales channels, button",
                   * and inert on Enter and Space. The chevron promised a
                   * disclosure, and there is none to promise — section collapse
                   * does not exist anywhere in this rail. `open` is derived per
                   * ITEM from the pathname, so there is no section state to
                   * disclose; inventing one would mean deciding what happens
                   * when the selected row sits inside a collapsed section, and
                   * hiding the row that says where you are is the cue this rail
                   * exists to give. That is a feature, not a fix.
                   *
                   * So the chevron goes and the element becomes what it always
                   * was: the name of the group beneath it. `PartnerFrame` drew
                   * the same heading as a non-control already — the two frames
                   * disagreed, and this is the half that was lying.
                   */
                  <h2 className="df-nav__title" id={navSectionTitleId(section.id)}>
                    {words({ label: section.label, labelKey: section.labelKey })}
                  </h2>
                ) : null}

                {section.items.map((item) => {
                  // A child match keeps the section open even when the parent's
                  // own path is unrelated (Content → Pages, children under
                  // `/content/…`). Parent "selected" only when its exact path
                  // matches and no child does — otherwise the parent would
                  // steal the selected state and collapse the open cue.
                  const nearest = nearestOf(item.children ?? []);
                  const childActive = nearest !== null;
                  const open = isWithin(item.path) || childActive;
                  const selected = isSelected(item.path) && !childActive;

                  return (
                    <div key={item.id}>
                      <NavRow
                        label={
                          <Counted
                            words={words(item)}
                            count={open ? 0 : (item.children ?? []).reduce((sum, { id }) => sum + (counts[id] ?? 0), 0)}
                          />
                        }
                        icon={item.icon}
                        selected={selected}
                        // The open section stays tinted while a child is
                        // selected, so the merchant can see where they are in
                        // the hierarchy without the parent stealing the
                        // selected state.
                        open={open && !selected}
                        unavailable={item.unavailable}
                        href={item.path}
                        onClick={() => onNavigate(item.path)}
                      />

                      {open && item.children && item.children.length > 0 ? (
                        <div className="df-nav__children">
                          {item.children.map((child) => (
                            <NavRow
                              key={child.id}
                              label={<Counted words={words(child)} count={counts[child.id] ?? 0} />}
                              child
                              selected={child === nearest}
                              unavailable={child.unavailable}
                              href={child.path}
                              onClick={() => onNavigate(child.path)}
                            />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                {/**
                  * There was an "Add" row pinned under the Apps heading here,
                  * navigating to `/` (**B82-006**).
                  *
                  * `/` is the store picker — a real route, borrowed from the
                  * "All stores" item in the store menu twenty lines up, which
                  * is how the row passed for alive. What it offered was not:
                  * there is no app store, no marketplace and no in-admin
                  * install route in this install. An app is installed by the
                  * app, through the OAuth consent screen at
                  * `/store/{handle}/oauth/authorize`, which a merchant cannot
                  * start from a rail. So the row named a capability that does
                  * not exist and then took whoever pressed it out of their
                  * store — R5, and the worse half of R5, because the
                  * destination resolved and nothing 404'd to give it away.
                  *
                  * Removed rather than repointed. The nearest real surface is
                  * Settings → Apps (`/store/{handle}/settings/apps`), which
                  * lists what is installed and can remove it — it is already a
                  * row in the settings rail, so nothing became unreachable,
                  * and labelling a list-and-uninstall screen "Add" would have
                  * swapped a dead control for a lying one.
                  *
                  * `nav.store.addApp` was an unused catalogue key and an exact
                  * duplicate of `nav.store.add` in both locales. Deleted at
                  * integration, once the catalogues were no longer another
                  * pod's open file.
                  */}
              </div>
            ))}
          </div>

          <div className="df-nav__footer">
            {createOptions.length > 0 ? (
              <div className="df-addmenu" ref={addMenu}>
                <NavRow
                  label={t('nav.store.add')}
                  icon="add"
                  open={addMenuOpen}
                  menu
                  onClick={() => setAddMenuOpen((open) => !open)}
                />
                {addMenuOpen ? (
                    <div className="df-addmenu__list" role="menu">
                      {createOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitem"
                          className="df-addmenu__item"
                          onClick={() => {
                            setAddMenuOpen(false);
                            onNavigate(option.path);
                          }}
                        >
                          {option.labelKey ? t(option.labelKey) : option.label}
                        </button>
                      ))}
                    </div>
                ) : null}
              </div>
            ) : null}
            {settingsPath ? (
              <NavRow
                // The last two rows of this rail are the frame's own rather than
                // declared data, and they were the two still in English after
                // sixty-five keys — a reminder that "the rail is translated" is a
                // claim about what renders, not about what is declared.
                label={t('nav.store.settings')}
                icon="settings"
                selected={settingsSelected}
                href={settingsPath}
                onClick={() => onNavigate(settingsPath)}
              />
            ) : null}
          </div>
        </nav>

        <main className="df-main">
          <StreamedContent>{children}</StreamedContent>
        </main>
      </div>
    </div>
  );
}

/** A row's words, and how many unread things are behind it. */
function Counted({ words, count }: { words: string; count: number }) {
  const t = useTranslate();
  if (count === 0) return words;
  return (
    <>
      {words}{' '}
      <span className="df-navrow__count">
        <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
        <span className="df-visually-hidden">{t('nav.unread', { count })}</span>
      </span>
    </>
  );
}

function NavRow({
  label,
  icon,
  selected = false,
  open = false,
  child = false,
  unavailable = false,
  menu = false,
  href,
  onClick,
}: {
  label: ReactNode;
  icon?: string;
  selected?: boolean;
  open?: boolean;
  child?: boolean;
  unavailable?: boolean;
  /** Opens a menu rather than going anywhere; `open` says whether it is. */
  menu?: boolean;
  /** Where the row goes. Absent for the one row that acts instead. */
  href?: string;
  onClick: () => void;
}) {
  const classes = [
    'df-navrow',
    child ? 'df-navrow--child' : '',
    selected ? 'df-navrow--selected' : '',
    open ? 'df-navrow--open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  /**
   * Its own translator rather than a prop threaded down from the frame: this
   * dot is the row's business, and passing a `t` through four call sites to
   * reach one `aria-label` is how a component ends up with a parameter nobody
   * can explain (**B71-005**).
   */
  const t = useTranslate();

  const content = (
    <>
      {child ? (
        // The connector the reference draws from the open parent to the
        // selected child. Only the selected child gets it — on every child it
        // would read as decoration rather than as "you are here".
        <span className="df-navrow__connector" aria-hidden="true">
          {selected ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M4 2v7a3 3 0 0 0 3 3h5m0 0-2.5-2.5M12 12l-2.5 2.5"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : null}
        </span>
      ) : (
        <span className="df-navrow__icon">{isIconName(icon) ? <Icon name={icon} /> : null}</span>
      )}
      <span className="df-navrow__label">{label}</span>
      {unavailable ? <span className="df-navrow__dot" aria-label={t('chrome.notInInstall')} /> : null}
    </>
  );

  return href ? (
    <a className={classes} aria-current={selected ? 'page' : undefined} {...appLink(href, onClick)}>
      {content}
    </a>
  ) : (
    <button
      type="button"
      className={classes}
      onClick={onClick}
      {...(menu ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': open } : {})}
    >
      {content}
    </button>
  );
}

/** Nav paths may carry a default query (`?location_id=…`); match on the path. */
function stripQuery(path: string): string {
  const at = path.indexOf('?');
  return at === -1 ? path : path.slice(0, at);
}
