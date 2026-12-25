'use client';

/**
 * UI · kit/IndexFilters.tsx
 * The bar above a list: which view it shows, what it is narrowed by, and which
 * columns it has.
 *
 * One bar for every list. The present view is a picker at its start, which also
 * holds what can be done with views; the field after it searches and filters;
 * the columns are at its end. Rows are put in order by the heads of the table.
 * The bar has a button for that only where there are no heads to press: on a
 * phone, in a grid, and for an order by something that is no column.
 * Layer: ui.
 */

import { useState, type ReactNode } from 'react';

import { useTranslate } from '../i18n/provider';
import { Button } from './Button';
import { ColumnPicker, type ColumnPickerProps } from './ColumnPicker';
import { FilterField, type AppliedFilter, type FilterAction, type IndexFilterChoice } from './FilterField';
import { Menu, type MenuAction } from './Menu';

export type { AppliedFilter, FilterAction, IndexFilterChoice } from './FilterField';

export interface IndexFilterTab {
  readonly id: string;
  readonly content: string;
  /** How many there are, after the name. */
  readonly count?: number;
  /** What can be done with this view. Offered while it is the present one. */
  readonly actions?: readonly MenuAction[];
}

export interface IndexSort {
  readonly options: readonly { readonly id: string; readonly label: string }[];
  readonly selected: string | null;
  readonly direction: 'asc' | 'desc';
  /** The column heads sort by all of these, so the button is for a phone alone. */
  readonly inHeads?: boolean;
  onChange(id: string, direction: 'asc' | 'desc'): void;
  /** Back to the list's own order. Given only while it is in another. */
  readonly onReset?: () => void;
}

export interface IndexFiltersProps {
  /** The views of the list. */
  readonly tabs?: readonly IndexFilterTab[];
  readonly selected?: number;
  readonly onSelect?: (index: number) => void;
  /** Keeps the present search and filters as a view. Not offered without it. */
  readonly onCreateView?: () => void;
  /** Writes the present filters over the selected view. */
  readonly onSaveView?: () => void;
  readonly queryValue?: string;
  /** What the box says when there is nothing in it but to search. */
  readonly queryPlaceholder?: string;
  readonly onQueryChange?: (value: string) => void;
  readonly appliedFilters?: readonly AppliedFilter[];
  readonly onClearAll?: () => void;
  /** Puts the list back to its view. */
  readonly onCancel?: () => void;
  /** Facet filters SC shows on the list (status, vendor, …) — §3.10. */
  readonly filterChoices?: readonly IndexFilterChoice[];
  /** Ways to narrow that open something of their own. */
  readonly filterActions?: readonly FilterAction[];
  /** Said under the list of filters. */
  readonly filterNote?: ReactNode;
  /** Whether the list is narrowed beyond its view. */
  readonly narrowed?: boolean;
  readonly sort?: IndexSort;
  readonly columns?: ColumnPickerProps;
  readonly loading?: boolean;
}

export function IndexFilters({
  tabs = [],
  selected = 0,
  onSelect,
  onCreateView,
  onSaveView,
  queryValue = '',
  queryPlaceholder,
  onQueryChange,
  appliedFilters = [],
  onClearAll,
  onCancel,
  filterChoices = [],
  filterActions = [],
  filterNote,
  narrowed = queryValue !== '' || appliedFilters.length > 0,
  sort,
  columns,
}: IndexFiltersProps) {
  const t = useTranslate();
  /** Another view starts the field anew, or words not yet asked for would stay in it. */
  const [round, setRound] = useState(0);
  const leaving = (go: () => void) => () => {
    setRound((now) => now + 1);
    go();
  };
  const filters = filterChoices.length > 0 || filterActions.length > 0;
  const present = tabs[selected];
  const reset = tabs.length > 0 ? onCancel : onClearAll;
  const keeps: MenuAction[] = [
    ...(onSaveView ? [{ content: t('kit.views.update'), onAction: onSaveView }] : []),
    ...(onCreateView ? [{ content: t('kit.views.saveAsNew'), onAction: onCreateView }] : []),
  ];
  const makes: MenuAction[] = narrowed
    ? keeps
    : onCreateView ? [{ content: t('kit.views.new'), icon: 'plus', onAction: onCreateView }] : [];
  /** Each kind of thing apart from the one before it. */
  const group = (actions: readonly MenuAction[]) => actions.map((action, at) => ({ ...action, startsGroup: at === 0 }));
  const items: MenuAction[] = [
    ...tabs.map((tab, index) => ({
      content: tab.content,
      detail: tab.count === undefined ? undefined : String(tab.count),
      selected: index === selected,
      onAction: leaving(() => onSelect?.(index)),
    })),
    ...group(makes),
    ...group(present?.actions ?? []),
  ];

  return (
    <div className="df-filters">
      {/* One view and nothing to do with it is no choice. */}
      {present && items.length > 1 ? (
        <span className="df-filters__view">
          <Menu
            label={present.content}
            accessibilityLabel={t('kit.views.present', { name: present.content })}
            variant="tertiary"
            picks
            items={items}
          />
        </span>
      ) : null}
      {onQueryChange || filters ? (
        <FilterField
          key={round}
          label={filters ? t('kit.filters.open') : (queryPlaceholder ?? t('chrome.search'))}
          value={queryValue}
          onChange={onQueryChange}
          applied={appliedFilters}
          choices={filterChoices}
          actions={filterActions}
          note={filterNote}
        />
      ) : null}
      {narrowed && (reset || keeps.length > 0) ? (
        <span className="df-filters__keep">
          {reset ? (
            <Button variant="tertiary" size="slim" onClick={leaving(reset)}>
              {t(tabs.length > 0 ? 'kit.views.reset' : 'list.filters.clearAll')}
            </Button>
          ) : null}
          {keeps.length > 1 ? (
            <Menu label={t('kit.views.save')} size="slim" align="end" items={keeps} />
          ) : keeps.length === 1 ? (
            <Button size="slim" onClick={keeps[0]!.onAction}>{t('kit.views.save')}</Button>
          ) : null}
        </span>
      ) : null}
      {sort?.options.length || columns ? (
        <span className="df-filters__tools">
          {sort?.options.length ? (
            <span className={sort.inHeads ? 'df-filters__phonesort' : undefined}>
              <SortMenu {...sort} />
            </span>
          ) : null}
          {columns ? <ColumnPicker {...columns} /> : null}
        </span>
      ) : null}
    </div>
  );
}

function SortMenu({ options, selected, direction, onChange, onReset }: IndexSort) {
  const t = useTranslate();
  return (
    <Menu
      label={t('kit.sort')}
      icon="sort"
      iconOnly
      variant="tertiary"
      align="end"
      items={[
        ...options.map((option) => ({
          content: option.label,
          selected: option.id === selected,
          onAction: () => onChange(option.id, direction),
        })),
        ...(selected === null
          ? []
          : (['asc', 'desc'] as const).map((way, at) => ({
              content: t(`kit.sort.${way}`),
              icon: at === 0 ? ('arrow-up' as const) : ('arrow-down' as const),
              selected: direction === way,
              startsGroup: at === 0,
              onAction: () => onChange(selected, way),
            }))),
        ...(onReset ? [{ content: t('kit.sort.own'), startsGroup: true, onAction: onReset }] : []),
      ]}
    />
  );
}
