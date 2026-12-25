'use client';

/**
 * UI · templates/SettingsScreen.tsx
 * The settings template: the list of sections, and the section that is open.
 *
 * The list stands in the dark column that `AdminFrame` opens beside the folded
 * navigation, and the sheet holds the section alone. It is drawn here and not
 * by the frame, because only this screen knows which sections there are; it is
 * laid over that column by the stylesheet. On a phone there is no room for a
 * column: the list is a screen of its own, and a section has a way back to it.
 * Every section has its own address (§8.5).
 * Layer: ui.
 */

import { Card } from '../primitives';

import { useState, type ReactNode } from 'react';

import { SETTINGS_NAV, SETTINGS_ORG_NAV, type SettingsNavRow } from '../navigation';
import { StoreAvatar } from '../components/StoreMenu';
import { appLink } from '../components/app-link';
import { Icon, isIconName, type IconName } from '../components/icons';
import { useWindowTitle } from '../components/window-title';
import { useTranslate } from '../i18n/provider';

export interface SettingsScreenProps {
  readonly activeSection: string;
  readonly title: string;
  /** The heading is the store itself, with its picture; the title names the window. */
  readonly storeHeading?: boolean;
  readonly storeName: string;
  readonly storeCount: number;
  readonly organizationName: string;
  /**
   * The address this store answers on, under the store's name in the rail.
   *
   * The reference shows it because an operator with four stores open in four
   * tabs identifies them by domain, not by a name they may have given two of
   * them.
   */
  readonly storeDomain?: string;
  /** Rows with nothing behind them for this store or this person. */
  readonly hiddenSections?: readonly string[];
  /** No section was asked for: a phone shows the list and waits. */
  readonly listFirst?: boolean;
  /** Where the list is, for the way back on a phone. */
  readonly listHref: string;
  /** Set on a screen inside a section: the way back to the list it came from. */
  readonly parent?: { readonly title: string; readonly href: string; onGo(href: string): void };
  /** Beside the title: a status, or a count. */
  readonly titleMetadata?: ReactNode;
  /** The buttons at the end of the title row. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  /** The address of a section, so its row can be opened in a tab of its own. */
  sectionHref(sectionId: string): string;
  onNavigate(sectionId: string): void;
  /** The way back on a phone. */
  onList(): void;
}

export function SettingsScreen({
  activeSection,
  title,
  storeHeading = false,
  storeName,
  storeCount,
  organizationName,
  storeDomain,
  hiddenSections = [],
  listFirst = false,
  listHref,
  parent,
  titleMetadata,
  actions,
  children,
  sectionHref,
  onNavigate,
  onList,
}: SettingsScreenProps) {
  const t = useTranslate();
  useWindowTitle(listFirst ? t('nav.store.settings') : title);

  const open = [...SETTINGS_ORG_NAV, ...SETTINGS_NAV].find((entry) => entry.id === activeSection);

  return (
    <div className={listFirst ? 'df-settings df-settings--list' : 'df-settings'}>
      <SettingsList
        activeSection={activeSection}
        storeName={storeName}
        storeCount={storeCount}
        organizationName={organizationName}
        storeDomain={storeDomain}
        hiddenSections={hiddenSections}
        sectionHref={sectionHref}
        onNavigate={onNavigate}
      />

      <div className="df-settings__body">
        <div className="df-settings__bar">
          {parent ? (
            <BackLink
              href={parent.href}
              name={parent.title}
              icon={isIconName(open?.icon) ? open.icon : undefined}
              onGo={() => parent.onGo(parent.href)}
            />
          ) : (
            <BackLink narrow href={listHref} name={t('nav.store.settings')} onGo={onList} />
          )}
          {actions ? <div className="df-settings__actions">{actions}</div> : null}
        </div>
        <div className="df-settings__column">
          <div className="df-settings__head">
            {storeHeading ? <StoreAvatar name={storeName} /> : null}
            <h1 className="df-settings__title">{storeHeading ? storeName : title}</h1>
            {titleMetadata}
          </div>
          <div className="df-settings__sections">{children}</div>
        </div>
      </div>
    </div>
  );
}

export type SettingsListProps = Pick<
  SettingsScreenProps,
  | 'activeSection' | 'storeName' | 'storeCount' | 'organizationName' | 'storeDomain' | 'hiddenSections'
  | 'sectionHref' | 'onNavigate'
>;

/**
 * The list alone, for a screen that belongs to the settings and has a page of
 * its own: the frame opens the column for it, and this fills it.
 */
export function SettingsList({
  activeSection,
  storeName,
  storeCount,
  organizationName,
  storeDomain,
  hiddenSections = [],
  sectionHref,
  onNavigate,
}: SettingsListProps) {
  const t = useTranslate();
  /**
   * Filtering the rail, which the reference offers and nineteen rows need.
   *
   * Local state rather than the URL: this is a way of finding a row, not a view
   * worth linking to, and putting it in the address would make every settings
   * link somebody shares carry somebody else's half-typed search.
   */
  const [filter, setFilter] = useState('');
  const term = filter.trim().toLowerCase();

  /**
   * The rail's words, and then the search over them (**B70-004**).
   *
   * The order matters and is the part that is easy to get wrong: filtering on
   * the DECLARED English while displaying the translation would give a French
   * operator a rail that answers to words it does not show — typing "Général"
   * would find nothing and typing "General" would find a row labelled
   * "Général". So the label is resolved first and the search reads what the
   * reader can actually see.
   */
  const words = (row: SettingsNavRow) => (row.labelKey ? t(row.labelKey) : row.label);
  const matches = (label: string) => term === '' || label.toLowerCase().includes(term);
  /** A row under another stands there while that one, or it itself, is open. A search finds it too. */
  const inPlace = ({ under }: SettingsNavRow) => !under || term !== '' || activeSection.split('/')[0] === under;
  const shown = (row: SettingsNavRow) => !hiddenSections.includes(row.id) && inPlace(row) && matches(words(row));
  const sections = SETTINGS_NAV.filter(shown);
  const organizationRows = SETTINGS_ORG_NAV.filter(shown);

  const row = (entry: SettingsNavRow) => (
    <SettingsNavItem
      key={entry.id}
      label={words(entry)}
      icon={entry.under ? undefined : entry.icon}
      under={Boolean(entry.under)}
      active={activeSection === entry.id}
      href={sectionHref(entry.id)}
      onClick={() => onNavigate(entry.id)}
    />
  );

  return (
    <div className="df-settings__side">
      {/* Where the list is the whole screen, it is what the page is called. */}
      <h1 className="df-settings__listtitle">{t('nav.store.settings')}</h1>
      <nav aria-label={t('nav.store.settings')} className="df-settings__rail">
        <label className="df-settings__find">
          <Icon name="search" size={16} outline />
          <input
            type="search"
            aria-label={t('chrome.searchSettings')}
            placeholder={t('chrome.searchSettings')}
            autoComplete="off"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>

        <div className="df-settings__scroll">
          {/* Organisation scope sits above the store, as in the reference. */}
          {organizationRows.length > 0 ? (
            <div className="df-settings__group">
              <RailHeading
                name={organizationName}
                // The noun is chosen here and interpolated, as for lists.
                line={t('chrome.storeCount', {
                  count: storeCount,
                  plural: storeCount === 1 ? t('chrome.store') : t('chrome.stores'),
                })}
                mark={<Icon name="organization" size={14} outline />}
              />
              {organizationRows.map(row)}
            </div>
          ) : null}

          {sections.length > 0 ? (
            <div className="df-settings__group">
              <RailHeading name={storeName} line={storeDomain} mark={<StoreAvatar name={storeName} />} />
              {sections.map(row)}
            </div>
          ) : null}

          {/* Asked of the rows themselves, so it agrees with what is on screen in any language. */}
          {term !== '' && sections.length === 0 && organizationRows.length === 0 ? (
            <p className="df-settings__none">{t('chrome.noSettingsMatch', { filter })}</p>
          ) : null}
        </div>
      </nav>
    </div>
  );
}

/** `narrow`: only where the list is not beside the section. */
function BackLink({ href, name, icon, narrow = false, onGo }: {
  href: string; name: string; icon?: IconName; narrow?: boolean; onGo(): void;
}) {
  const t = useTranslate();
  return (
    <a
      {...appLink(href, onGo)}
      className={narrow ? 'df-settings__up df-settings__up--narrow' : 'df-settings__up'}
      aria-label={t('chrome.backTo', { name })}
    >
      <span className="df-page__round"><Icon name="chevron-left" size={16} /></span>
      {icon ? <Icon name={icon} size={16} outline /> : null}
      <span>{name}</span>
    </a>
  );
}

/** Whose settings the rows under it are. */
function RailHeading({ name, line, mark }: { name: string; line?: string; mark: ReactNode }) {
  return (
    <div className="df-settings__whose">
      <span>
        <strong>{name}</strong>
        {line ? <small title={line}>{line}</small> : null}
      </span>
      {mark}
    </div>
  );
}

function SettingsNavItem({
  label,
  icon,
  under,
  active,
  href,
  onClick,
}: {
  label: string;
  under: boolean;
  /** Named from the kit's own set; an unknown name draws nothing. */
  icon?: string;
  active: boolean;
  href: string;
  onClick(): void;
}) {
  return (
    <a
      {...appLink(href, onClick)}
      className={under ? 'df-settings__row df-settings__row--under' : 'df-settings__row'}
      /* Said, not only coloured: nineteen links otherwise sound the same. */
      aria-current={active ? 'page' : undefined}
    >
      {/* Decorative: the label beside it is what a screen reader reads. */}
      {icon && isIconName(icon) ? <Icon name={icon} size={16} outline /> : null}
      <span>{label}</span>
    </a>
  );
}

/**
 * One part of a settings page: its heading and explanation on the page, and
 * what can be set in a card under them.
 */
export function SettingsCard({
  title,
  description,
  actions,
  children,
}: {
  /** Left out when it would only repeat the title of the page. */
  title?: string;
  description?: string;
  /** At the end of the heading's row. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card title={title} description={description} actions={actions}>
      <div className="df-settings__fields">{children}</div>
    </Card>
  );
}

/** A list in a settings card; it reaches the card's edges. */
export function SettingsRows({ children }: { children: ReactNode }) {
  return <ul className="df-setrows">{children}</ul>;
}

/**
 * One line of it: a name, a line under it, and what is at the end. With an
 * address the whole line is a link and ends in a chevron; with `onPress` it is
 * a button that opens a dialog, and ends in the same.
 */
export function SettingsRow({
  href,
  onGo,
  onPress,
  name,
  line,
  end,
  mark,
  icon,
  control,
}: {
  href?: string;
  onGo?(href: string): void;
  onPress?(): void;
  name: ReactNode;
  line?: ReactNode;
  end?: ReactNode;
  /** Its first letter stands before it, as a store's does. */
  mark?: string;
  /** Or a glyph, for one of a fixed set of kinds. The line above it then starts under its name. */
  icon?: IconName;
  /** Something to press at the end of a line that leads somewhere, a switch say. It stands beside the link, not in it. */
  control?: ReactNode;
}) {
  const inside = (
    <>
      {mark ? <StoreAvatar name={mark} /> : null}
      {icon ? <span className="df-setrow__icon"><Icon name={icon} size={16} outline /></span> : null}
      <span className="df-setrow__main">
        <span className="df-setrow__name">{name}</span>
        {line ? <span className="df-setrow__line">{line}</span> : null}
      </span>
      {end || end === 0 ? <span className="df-setrow__end">{end}</span> : null}
      {control ? <span className="df-setrow__gap" /> : null}
      {href || onPress ? <Icon name="chevron-right" size={16} /> : null}
    </>
  );
  return (
    <li className={control ? 'df-setrow__host' : undefined}>
      {href ? (
        <a className={`df-setrow df-setrow--go${icon ? ' df-setrow--icon' : ''}`} {...appLink(href, onGo && (() => onGo(href)))}>
          {inside}
        </a>
      ) : onPress ? (
        <button type="button" className="df-setrow df-setrow--go" aria-haspopup="dialog" onClick={onPress}>
          {inside}
        </button>
      ) : (
        <div className="df-setrow">{inside}</div>
      )}
      {control ? <span className="df-setrow__control">{control}</span> : null}
    </li>
  );
}
