/**
 * UI · templates/SettingsScreen.tsx
 * The settings template: the list of sections beside the section that is open.
 * The admin's own navigation stays where it is, so nobody leaves the store to
 * change it. On a phone the list is a screen of its own, and a section has a
 * way back to it. Every section has its own address (§8.5).
 * Layer: ui.
 */

import { BlockStack, Card } from '../primitives';
import { TextField } from '../kit/TextField';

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
  useWindowTitle(title);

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
  const t = useTranslate();
  const words = (row: SettingsNavRow) => (row.labelKey ? t(row.labelKey) : row.label);
  const matches = (label: string) => term === '' || label.toLowerCase().includes(term);
  const shown = (row: SettingsNavRow) => !hiddenSections.includes(row.id) && matches(words(row));
  const sections = SETTINGS_NAV.filter(shown);
  const organizationRows = SETTINGS_ORG_NAV.filter(shown);

  const row = (entry: SettingsNavRow) => (
    <SettingsNavItem
      key={entry.id}
      label={words(entry)}
      icon={entry.icon}
      active={activeSection === entry.id}
      href={sectionHref(entry.id)}
      onClick={() => onNavigate(entry.id)}
    />
  );

  return (
    <div className={listFirst ? 'df-settings df-settings--list' : 'df-settings'}>
      <div className="df-settings__side">
        <nav aria-label={t('nav.store.settings')} className="df-settings__rail">
          <TextField
            label={t('chrome.searchSettings')}
            labelHidden
            type="search"
            placeholder={t('chrome.search')}
            autoComplete="off"
            value={filter}
            onChange={setFilter}
          />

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
              />
              {organizationRows.map(row)}
            </div>
          ) : null}

          {sections.length > 0 ? (
            <div className="df-settings__group">
              <RailHeading name={storeName} line={storeDomain} />
              {sections.map(row)}
            </div>
          ) : null}

          {/* Asked of the rows themselves, so it agrees with what is on screen in any language. */}
          {term !== '' && sections.length === 0 && organizationRows.length === 0 ? (
            <p className="df-settings__none">{t('chrome.noSettingsMatch', { filter })}</p>
          ) : null}
        </nav>
      </div>

      <div className="df-settings__body">
        <div className="df-settings__head">
          {parent ? (
            <BackLink href={parent.href} name={parent.title} onGo={() => parent.onGo(parent.href)} />
          ) : (
            <BackLink narrow href={listHref} name={t('nav.store.settings')} onGo={onList} />
          )}
          <h1 className="df-settings__title">{title}</h1>
          {titleMetadata}
          {actions ? <div className="df-settings__actions">{actions}</div> : null}
        </div>
        <BlockStack gap="600">{children}</BlockStack>
      </div>
    </div>
  );
}

/** `narrow`: only where the list is not beside the section. */
function BackLink({ href, name, narrow = false, onGo }: { href: string; name: string; narrow?: boolean; onGo(): void }) {
  const t = useTranslate();
  return (
    <a
      {...appLink(href, onGo)}
      className={narrow ? 'df-settings__up df-settings__up--narrow' : 'df-settings__up'}
      aria-label={t('chrome.backTo', { name })}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M15 10H5m0 0 4-4m-4 4 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}

/** Whose settings the rows under it are. */
function RailHeading({ name, line }: { name: string; line?: string }) {
  return (
    <div className="df-settings__whose">
      <StoreAvatar name={name} />
      <span>
        <strong>{name}</strong>
        {line ? <small>{line}</small> : null}
      </span>
    </div>
  );
}

function SettingsNavItem({
  label,
  icon,
  active,
  href,
  onClick,
}: {
  label: string;
  /** Named from the kit's own set; an unknown name draws nothing. */
  icon?: string;
  active: boolean;
  href: string;
  onClick(): void;
}) {
  return (
    <a
      {...appLink(href, onClick)}
      className="df-settings__row"
      /* Said, not only coloured: nineteen links otherwise sound the same. */
      aria-current={active ? 'page' : undefined}
    >
      {/* Decorative: the label beside it is what a screen reader reads. */}
      {icon && isIconName(icon) ? <Icon name={icon} size={18} /> : null}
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
      <BlockStack gap="300">{children}</BlockStack>
    </Card>
  );
}

/** A list in a settings card; it reaches the card's edges. */
export function SettingsRows({ children }: { children: ReactNode }) {
  return <ul className="df-setrows">{children}</ul>;
}

/**
 * One line of it: a name, a line under it, and what is at the end. With an
 * address the whole line is a link and ends in a chevron.
 */
export function SettingsRow({
  href,
  onGo,
  name,
  line,
  end,
  mark,
  icon,
}: {
  href?: string;
  onGo?(href: string): void;
  name: ReactNode;
  line?: ReactNode;
  end?: ReactNode;
  /** Its first letter stands before it, as a store's does. */
  mark?: string;
  /** Or a glyph, for one of a fixed set of kinds. The line above it then starts under its name. */
  icon?: IconName;
}) {
  const inside = (
    <>
      {mark ? <StoreAvatar name={mark} /> : null}
      {icon ? <Icon name={icon} size={18} outline /> : null}
      <span className="df-setrow__main">
        <span className="df-setrow__name">{name}</span>
        {line ? <span className="df-setrow__line">{line}</span> : null}
      </span>
      {end || end === 0 ? <span className="df-setrow__end">{end}</span> : null}
      {href ? <Icon name="chevron-right" size={16} /> : null}
    </>
  );
  return (
    <li>
      {href ? (
        <a className={`df-setrow df-setrow--go${icon ? ' df-setrow--icon' : ''}`} {...appLink(href, onGo && (() => onGo(href)))}>
          {inside}
        </a>
      ) : (
        <div className="df-setrow">{inside}</div>
      )}
    </li>
  );
}
