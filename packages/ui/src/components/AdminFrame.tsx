'use client';

/**
 * UI · components/AdminFrame.tsx
 * The admin's frame: a dark side navigation and the page as a white sheet in it.
 *
 * There is no top bar. From its top the navigation holds the mark, the search,
 * the rows with the ones under the open section, and at its foot what the
 * person can create, Settings, their store and its alerts. It folds to a column
 * of icons, and the device remembers that. A phone gets the page alone, a bar
 * under it with Home, Search and the menu, and the store with its alerts at the
 * head of Home.
 *
 * The chrome is drawn here once so no screen can drift from it. Everything on
 * the sheet is the kit's.
 * Layer: ui.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { AlertsPanel, type FrameAlert } from './AlertsPanel';
import { appLink } from './app-link';
import { Icon, isIconName } from './icons';
import { navSectionTitleId, railSections } from './rail-sections';
import { SearchDialog, type SearchDialogProps } from './SearchDialog';
import { SectionIcon } from './section-icon';
import { StoreMenu, type FrameStore } from './StoreMenu';
import { StreamedContent } from './StreamedContent';
import { WindowPlaceContext } from './window-title';
import { CONTENT_ID, SkipLink } from './SkipLink';
import { useMenu } from './use-menu';
import { ToastHost } from '../kit/Toast';
import { useTranslate } from '../i18n/provider';
import type { NavSection } from '../navigation';

export type AdminFrameStore = FrameStore;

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
  /** What waits in this store. Absent draws no bell: a frame with no alerts to tell has no such place. */
  readonly alerts?: readonly FrameAlert[];
  readonly onAlertsRead?: (ids: readonly string[]) => void;
  readonly searchTerm?: string;
  readonly onNavigate: (path: string) => void;
  /** All the results for some words, on a page of their own. */
  readonly onSearch: (term: string) => void;
  /** What search looks through while somebody types. */
  readonly searchKinds?: SearchDialogProps['kinds'];
  readonly onLookUp?: SearchDialogProps['onLookUp'];
  readonly onSwitchStore: (handle: string) => void;
  readonly onSignOut: () => void;
  readonly children: ReactNode;
}

/** Where this device remembers a folded navigation. */
const FOLDED_KEY = 'df.rail.folded';

export function AdminFrame({
  brandName,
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
  alerts,
  onAlertsRead,
  searchTerm = '',
  onNavigate,
  onSearch,
  searchKinds,
  onLookUp,
  onSwitchStore,
  onSignOut,
  children,
}: AdminFrameProps) {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenu = useMenu(addMenuOpen, () => setAddMenuOpen(false));
  // On a narrow screen the rail is a drawer; on a wide one this changes nothing.
  const [railOpen, setRailOpen] = useState(false);
  const railRef = useRef<HTMLElement>(null);
  const railButtonRef = useRef<HTMLButtonElement>(null);
  const [folded, setFolded] = useState(false);
  const [searching, setSearching] = useState(false);
  /** The name of the folded row under the pointer or the keyboard. */
  const [tip, setTip] = useState<{ readonly words: string; readonly top: number } | null>(null);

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

  // After the first draw: the server cannot know what this device remembers.
  useEffect(() => {
    try {
      if (localStorage.getItem(FOLDED_KEY) === '1') setFolded(true);
    } catch {
      // A private window remembers nothing.
    }
  }, []);
  const fold = (next: boolean) => {
    setFolded(next);
    setTip(null);
    try {
      localStorage.setItem(FOLDED_KEY, next ? '1' : '0');
    } catch {
      // As above.
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setSearching((now) => !now);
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

  /** The icon of where they are, for the head of the page. */
  const here = nearestOf(
    sections.flatMap((section) =>
      section.items.flatMap((item) => [
        { path: item.path, icon: item.icon },
        ...(item.children ?? []).map((child) => ({ ...child, icon: child.icon ?? item.icon })),
      ]),
    ),
  )?.icon;
  const sectionIcon = settingsSelected ? 'settings' : isIconName(here) ? here : null;

  const screens = useMemo(
    () =>
      sections.flatMap((section) =>
        section.items
          .flatMap((item) => [item, ...(item.children ?? [])])
          .filter((item) => !item.unavailable)
          .map((item) => ({ id: `screen-${item.id}`, title: item.labelKey ? t(item.labelKey) : item.label, path: item.path })),
      ),
    [sections, t],
  );

  /** Names a folded row beside it. The list scrolls and would cut off a name drawn inside it. */
  const nameRow = (target: EventTarget) => {
    if (!folded) return;
    const row = (target as HTMLElement).closest?.('.df-navrow');
    const words = row?.querySelector('.df-navrow__label')?.textContent;
    setTip(row && words ? { words, top: row.getBoundingClientRect().top } : null);
  };

  const place = useMemo(() => ({ brand: brandName, place: store.name }), [brandName, store.name]);

  const storeMenu = (below: boolean) => (
    <StoreMenu
      store={store}
      stores={stores}
      below={below}
      onNavigate={onNavigate}
      onSwitchStore={onSwitchStore}
      onSignOut={onSignOut}
    />
  );
  const bell = (below: boolean) =>
    alerts ? <AlertsPanel alerts={alerts} below={below} onRead={onAlertsRead ?? (() => {})} onNavigate={onNavigate} /> : null;

  return (
    <div className={folded ? 'df-shell df-shell--folded' : 'df-shell'}>
      <SkipLink />
      <ToastHost />
      {searching ? (
        <SearchDialog
          onClose={() => setSearching(false)}
          storeName={store.name}
          storageKey={`df.search.${store.handle}`}
          startsWith={searchTerm}
          kinds={searchKinds}
          screens={screens}
          onLookUp={onLookUp}
          onNavigate={onNavigate}
          onSearch={onSearch}
        />
      ) : null}

      <div className="df-body">
        {railOpen ? <div className="df-nav__scrim" onClick={() => setRailOpen(false)} /> : null}
        <nav
          id="df-rail"
          ref={railRef}
          className={railOpen ? 'df-nav df-nav--open' : 'df-nav'}
          aria-label={t('chrome.navMain')}
          onMouseOver={(event) => nameRow(event.target)}
          onMouseLeave={() => setTip(null)}
          onFocus={(event) => nameRow(event.target)}
          onBlur={() => setTip(null)}
        >
          <div className="df-nav__head">
            <a className="df-brand" {...appLink(storeRoot, () => onNavigate(storeRoot))}>
              <span className="df-brand__mark" aria-hidden="true">
                {brandName.slice(0, 1).toUpperCase()}
              </span>
              <span className="df-brand__name">{brandName}</span>
            </a>
            <button
              type="button"
              className="df-nav__fold"
              aria-label={t(folded ? 'chrome.unfold' : 'chrome.fold')}
              title={t(folded ? 'chrome.unfold' : 'chrome.fold')}
              onClick={() => fold(!folded)}
            >
              <Icon name="sidebar" size={18} />
            </button>
            <button
              type="button"
              className="df-nav__close"
              aria-label={t('chrome.closeMenu')}
              onClick={() => {
                setRailOpen(false);
                railButtonRef.current?.focus();
              }}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <button type="button" className="df-find-button" onClick={() => setSearching(true)}>
            <Icon name="search" size={18} outline />
            <span className="df-find-button__words">{t('chrome.search')}</span>
            <kbd aria-hidden="true">⌘K</kbd>
          </button>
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
                        label={words(item)}
                        count={open && !folded ? 0 : (item.children ?? []).reduce((sum, { id }) => sum + (counts[id] ?? 0), 0)}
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
                              label={words(child)}
                              count={counts[child.id] ?? 0}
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
            <div className="df-nav__store">
              {storeMenu(false)}
              {bell(false)}
            </div>
          </div>
          {tip ? <span className="df-nav__tip" aria-hidden="true" style={{ insetBlockStart: tip.top }}>{tip.words}</span> : null}
        </nav>

        <main className="df-main" id={CONTENT_ID} tabIndex={-1}>
          {pathname === storeRoot ? (
            <div className="df-phonehead">
              {storeMenu(true)}
              {bell(true)}
            </div>
          ) : null}
          <SectionIcon.Provider value={sectionIcon}>
            <WindowPlaceContext.Provider value={place}>
              <StreamedContent>{children}</StreamedContent>
            </WindowPlaceContext.Provider>
          </SectionIcon.Provider>
        </main>
      </div>

      <nav className="df-phonebar" aria-label={t('chrome.navPhone')}>
        <a aria-current={pathname === storeRoot ? 'page' : undefined} {...appLink(storeRoot, () => onNavigate(storeRoot))}>
          <Icon name="home" size={20} outline />
          <span>{t('nav.store.home')}</span>
        </a>
        <button type="button" onClick={() => setSearching(true)}>
          <Icon name="search" size={20} outline />
          <span>{t('chrome.search')}</span>
        </button>
        <button
          type="button"
          ref={railButtonRef}
          aria-expanded={railOpen}
          aria-controls="df-rail"
          onClick={() => setRailOpen((open) => !open)}
        >
          <Icon name="menu" size={20} />
          <span>{t('chrome.more')}</span>
        </button>
      </nav>
    </div>
  );
}

function NavRow({
  label,
  count = 0,
  icon,
  selected = false,
  open = false,
  child = false,
  unavailable = false,
  menu = false,
  href,
  onClick,
}: {
  label: string;
  /** Unread things behind it. */
  count?: number;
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
      {child ? null : (
        <span className="df-navrow__icon">{isIconName(icon) ? <Icon name={icon} size={18} outline /> : null}</span>
      )}
      <span className="df-navrow__label">{label}</span>
      {count > 0 ? (
        <span className="df-navrow__count">
          <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
          <span className="df-visually-hidden">{t('nav.unread', { count })}</span>
        </span>
      ) : null}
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
