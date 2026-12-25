'use client';

/**
 * UI · kit/IndexFilters.tsx
 * The views of a list, its search, its filters and its order.
 *
 * The views are a `tablist` with real `tab` roles, because they ARE tabs: arrow
 * keys move between them and a screen reader says "2 of 5". Search and filters
 * wait behind one button and take the place of the tabs, so a list that nobody
 * is narrowing spends one line on this. A list without views has nothing to
 * hide them behind and shows them at once.
 *
 * Each applied filter is a chip of its own: pressed, it offers its other
 * values; its cross takes it off and leaves the rest.
 * Layer: ui.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Icon } from '../components/icons';
import { useTranslate } from '../i18n/provider';
import { SPACE } from '../system/scales';
import { Button } from './Button';
import { Menu, type MenuAction } from './Menu';
import { InlineStack } from './Stack';
import { Tag } from './Tag';
import { TextField } from './TextField';

export interface IndexFilterTab {
  readonly id: string;
  readonly content: string;
  /** How many there are, after the name. */
  readonly count?: number;
  /** What can be done with this view. A press on it while it is the present one opens them. */
  readonly actions?: readonly MenuAction[];
}

export interface AppliedFilter {
  readonly key: string;
  readonly label: string;
  /** Which of the `filterChoices` it came from, so it can be changed in place. */
  readonly choiceKey?: string;
  readonly value?: string;
  readonly onRemove: () => void;
}

export interface IndexFilterChoice {
  readonly key: string;
  readonly label: string;
  readonly options: readonly { label: string; value: string }[];
  onSelect(value: string): void;
}

export interface IndexSort {
  readonly options: readonly { readonly id: string; readonly label: string }[];
  readonly selected: string | null;
  readonly direction: 'asc' | 'desc';
  onChange(id: string, direction: 'asc' | 'desc'): void;
}

export interface IndexFiltersProps {
  readonly tabs?: readonly IndexFilterTab[];
  readonly selected?: number;
  readonly onSelect?: (index: number) => void;
  /** Keeps the present search and filters as a view. No button without it. */
  readonly onCreateView?: () => void;
  /** Writes the present filters over the selected view. */
  readonly onSaveView?: () => void;
  readonly queryValue?: string;
  readonly queryPlaceholder?: string;
  readonly onQueryChange?: (value: string) => void;
  readonly onQueryClear?: () => void;
  readonly appliedFilters?: readonly AppliedFilter[];
  readonly onClearAll?: () => void;
  /** Leaves the search and undoes what was typed. Drawn only where there are tabs to go back to. */
  readonly onCancel?: () => void;
  /** Facet filters SC shows on the list (status, vendor, …) — §3.10. */
  readonly filterChoices?: readonly IndexFilterChoice[];
  /** Whether the list is narrowed beyond its view, which keeps the search open. */
  readonly narrowed?: boolean;
  readonly sort?: IndexSort;
  /** More ways to narrow, below the filters. */
  readonly tools?: ReactNode;
  readonly loading?: boolean;
}

/** Long enough that a word is one request, short enough to feel like typing. */
const TYPING_MS = 250;

/**
 * What is in the box belongs to the person typing. The address follows, and a
 * slow answer to an earlier letter must not put that letter back.
 */
function SearchBox({ label, value, onChange, focused }: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly focused: boolean;
}) {
  const [typed, setTyped] = useState(value);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; value: string } | null>(null);
  const said = useRef(value);
  const send = useRef(onChange);
  send.current = onChange;

  useEffect(() => {
    if (pending.current || value === said.current) return;
    said.current = value;
    setTyped(value);
  }, [value]);

  const flush = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    said.current = pending.current.value;
    pending.current = null;
    send.current(said.current);
  };
  useEffect(() => () => {
    if (pending.current) clearTimeout(pending.current.timer);
  }, []);

  return (
    // Enter asks at once. Not a form: some lists stand inside one.
    <div
      className="df-filters__search"
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        flush();
      }}
    >
      <TextField
        label={label}
        labelHidden
        type="search"
        placeholder={label}
        autoFocus={focused}
        value={typed}
        onBlur={flush}
        onChange={(next) => {
          setTyped(next);
          if (pending.current) clearTimeout(pending.current.timer);
          pending.current = { value: next, timer: setTimeout(flush, TYPING_MS) };
        }}
      />
    </div>
  );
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
  narrowed = queryValue !== '' || appliedFilters.length > 0,
  sort,
  tools,
}: IndexFiltersProps) {
  const t = useTranslate();
  const placeholder = queryPlaceholder ?? t('chrome.search');
  const folds = tabs.length > 0;
  const [opened, setOpened] = useState(false);
  /** The filter somebody asked for and has not given a value yet. */
  const [adding, setAdding] = useState<string | null>(null);
  const tabRow = useRef<HTMLDivElement>(null);
  // A view that was just made is the last of the row, which a phone shows the start of.
  const present = tabs[selected]?.id;
  useEffect(() => {
    const row = tabRow.current?.querySelector<HTMLElement>('[role="tablist"]');
    const tab = row?.querySelectorAll<HTMLElement>('[role="tab"]')[selected];
    if (!row || !tab) return;
    const [seen, wanted] = [row.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (wanted.left < seen.left) row.scrollLeft -= seen.left - wanted.left;
    else if (wanted.right > seen.right) row.scrollLeft += Math.min(wanted.right - seen.right, wanted.left - seen.left);
  }, [present, selected, opened, narrowed]);
  const canNarrow = Boolean(onQueryChange) || filterChoices.length > 0 || Boolean(tools);
  const open = canNarrow && (!folds || opened || narrowed);

  const search = onQueryChange ? (
    <SearchBox label={placeholder} value={queryValue} onChange={onQueryChange} focused={opened && folds} />
  ) : null;
  const unused = filterChoices.filter(
    (choice) => choice.key !== adding && !appliedFilters.some((filter) => filter.choiceKey === choice.key),
  );
  const added = filterChoices.find((choice) => choice.key === adding);

  const move = (event: { key: string; preventDefault(): void }) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (selected + step + tabs.length) % tabs.length;
    onSelect?.(next);
    tabRow.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div className="df-filters">
      <div className="df-filters__row">
        {folds && !open ? (
          <div className="df-filters__tabs" ref={tabRow}>
            <div role="tablist" aria-label={t('kit.views')} className="df-filters__tablist">
              {tabs.map((tab, index) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className="df-tab"
                  aria-selected={index === selected}
                  // Only the current tab is tabbable; arrow keys move within the
                  // set. That is what a tablist is, and what stops a long row of
                  // views from swallowing the tab key.
                  tabIndex={index === selected ? 0 : -1}
                  onClick={() => onSelect?.(index)}
                  onKeyDown={move}
                >
                  {tab.content}
                  {tab.count === undefined ? null : <span className="df-tab__count">{tab.count}</span>}
                </button>
              ))}
            </div>
            {tabs[selected]?.actions?.length ? (
              <span className="df-filters__manage">
                <Menu
                  label={t('kit.views.manage', { name: tabs[selected].content })}
                  icon="chevron-down"
                  iconOnly
                  variant="tertiary"
                  items={tabs[selected].actions}
                />
              </span>
            ) : null}
            {onCreateView ? (
              <span className="df-filters__manage">
                <Button variant="tertiary" icon="plus" accessibilityLabel={t('kit.views.create')} onClick={onCreateView} />
              </span>
            ) : null}
          </div>
        ) : (
          search
        )}

        {folds && canNarrow && !open ? (
          <button
            type="button"
            className="df-button df-button--secondary df-button--medium"
            aria-label={t('kit.filters.open')}
            title={t('kit.filters.open')}
            onClick={() => setOpened(true)}
          >
            <Icon name="search" size={16} outline />
            <Icon name="filter" size={16} />
          </button>
        ) : null}
        {folds && open ? (
          <>
            <Button
              variant="tertiary"
              onClick={() => {
                setOpened(false);
                setAdding(null);
                if (narrowed) onCancel?.();
              }}
            >
              {t('kit.cancel')}
            </Button>
            {onSaveView || onCreateView ? (
              <span className="df-filters__manage df-filters__save">
                <Button disabled={!narrowed} onClick={onSaveView ?? onCreateView}>
                  {t(onSaveView ? 'kit.views.save' : 'kit.views.saveAs')}
                </Button>
              </span>
            ) : null}
          </>
        ) : null}
        {sort && sort.options.length > 0 ? (
          <Menu
            label={t('kit.sort')}
            icon="sort"
            iconOnly
            align="end"
            items={[
              ...sort.options.map((option) => ({
                content: option.label,
                selected: option.id === sort.selected,
                onAction: () => sort.onChange(option.id, sort.direction),
              })),
              ...(sort.selected === null
                ? []
                : (['asc', 'desc'] as const).map((direction, at) => ({
                    content: t(`kit.sort.${direction}`),
                    icon: at === 0 ? ('arrow-up' as const) : ('arrow-down' as const),
                    selected: sort.direction === direction,
                    startsGroup: at === 0,
                    onAction: () => sort.onChange(sort.selected!, direction),
                  }))),
            ]}
          />
        ) : null}
      </div>

      {open && (filterChoices.length > 0 || appliedFilters.length > 0) ? (
        <div className="df-filters__chips">
          <InlineStack gap="200">
            {appliedFilters.map((filter) => {
              const choice = filterChoices.find((entry) => entry.key === filter.choiceKey);
              return choice ? (
                <span className="df-chip" key={filter.key}>
                  <Menu
                    label={filter.label}
                    variant="tertiary"
                    size="slim"
                    items={choice.options.map((option) => ({
                      content: option.label,
                      selected: option.value === filter.value,
                      onAction: () => choice.onSelect(option.value),
                    }))}
                  />
                  <button
                    type="button"
                    className="df-tag__remove"
                    aria-label={t('kit.tag.remove', { name: filter.label })}
                    onClick={filter.onRemove}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </span>
              ) : (
                <Tag key={filter.key} onRemove={filter.onRemove}>
                  {filter.label}
                </Tag>
              );
            })}
            {added ? (
              <span className="df-chip" key={`adding-${added.key}`}>
                <Menu
                  label={added.label}
                  variant="tertiary"
                  size="slim"
                  startsOpen
                  onDismiss={() => setAdding(null)}
                  items={added.options.map((option) => ({
                    content: option.label,
                    selected: false,
                    onAction: () => {
                      setAdding(null);
                      added.onSelect(option.value);
                    },
                  }))}
                />
              </span>
            ) : null}
            {unused.length > 0 ? (
              <Menu
                label={t('kit.filters.add')}
                icon="plus"
                size="slim"
                variant="tertiary"
                items={unused.map((choice) => ({
                  content: choice.label,
                  onAction: () => setAdding(choice.key),
                }))}
              />
            ) : null}
            {onClearAll && appliedFilters.length > 0 ? (
              <Button variant="tertiary" size="slim" onClick={onClearAll}>
                {t('list.filters.clearAll')}
              </Button>
            ) : null}
          </InlineStack>
        </div>
      ) : null}
      {open && tools ? <div style={{ paddingBlockStart: SPACE['100'] }}>{tools}</div> : null}
    </div>
  );
}
