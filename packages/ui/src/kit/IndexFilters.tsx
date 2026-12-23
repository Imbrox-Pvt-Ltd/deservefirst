'use client';

/**
 * UI · kit/IndexFilters.tsx
 * The saved views, the search box and the filters applied to a list.
 *
 * The tabs are a `tablist` with real `tab` roles, because saved views ARE tabs:
 * arrow keys move between them and a screen reader says "2 of 5". A row of
 * buttons looks the same and gives none of that.
 *
 * Applied filters render as removable tags rather than as a summary sentence,
 * so each one can be taken off individually. A single "3 filters applied" with
 * one "clear" is how somebody loses two filters they wanted to keep.
 * Layer: ui.
 */

import { color } from '../system/colors';
import { RADIUS, SPACE } from '../system/scales';
import { Button } from './Button';
import { InlineStack } from './Stack';
import { Tag } from './Tag';
import { TextField } from './TextField';

import { useTranslate } from '../i18n/provider';

export interface IndexFilterTab {
  readonly id: string;
  readonly content: string;
}

export interface AppliedFilter {
  readonly key: string;
  readonly label: string;
  readonly onRemove: () => void;
}

export interface IndexFilterChoice {
  readonly key: string;
  readonly label: string;
  readonly options: readonly { label: string; value: string }[];
  onSelect(value: string): void;
}

export interface IndexFiltersProps {
  readonly tabs?: readonly IndexFilterTab[];
  readonly selected?: number;
  readonly onSelect?: (index: number) => void;
  readonly queryValue?: string;
  readonly queryPlaceholder?: string;
  readonly onQueryChange?: (value: string) => void;
  readonly onQueryClear?: () => void;
  readonly appliedFilters?: readonly AppliedFilter[];
  readonly onClearAll?: () => void;
  /** Facet filters SC shows on the list (status, vendor, …) — §3.10. */
  readonly filterChoices?: readonly IndexFilterChoice[];
  readonly loading?: boolean;
}

export function IndexFilters({
  tabs = [],
  selected = 0,
  onSelect,
  queryValue = '',
  queryPlaceholder,
  onQueryChange,
  appliedFilters = [],
  onClearAll,
  filterChoices = [],
}: IndexFiltersProps) {
  const t = useTranslate();

  /**
   * The default when a caller names no placeholder (**B72-004**).
   *
   * It was the literal `'Search'` in the parameter list, which is a default a
   * hook cannot reach — so it is resolved here instead, and it reuses the
   * frame's own key rather than adding a second word for the same thing.
   */
  const placeholder = queryPlaceholder ?? t('chrome.search');

  return (
    <div style={{ borderBlockEnd: `1px solid ${color('border')}` }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: SPACE['300'],
          padding: SPACE['200'],
          flexWrap: 'wrap',
        }}
      >
        {tabs.length > 0 ? (
          <div role="tablist" aria-label={t('kit.views')} style={{ display: 'flex', flexWrap: 'wrap', gap: SPACE['100'] }}>
            {tabs.map((tab, index) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={index === selected}
                // Only the current tab is tabbable; arrow keys move within the
                // set. That is what a tablist is, and what stops a long row of
                // views from swallowing the tab key.
                tabIndex={index === selected ? 0 : -1}
                onClick={() => onSelect?.(index)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                  event.preventDefault();
                  const step = event.key === 'ArrowRight' ? 1 : -1;
                  onSelect?.((index + step + tabs.length) % tabs.length);
                }}
                style={{
                  border: 0,
                  borderRadius: RADIUS['200'],
                  padding: `${SPACE['150']} ${SPACE['300']}`,
                  background: index === selected ? color('surfaceSelected') : 'transparent',
                  color: index === selected ? color('text') : color('textSecondary'),
                  font: 'inherit',
                  fontSize: 13,
                  fontWeight: index === selected ? 600 : 450,
                  cursor: 'pointer',
                }}
              >
                {tab.content}
              </button>
            ))}
          </div>
        ) : null}

        {/**
          * The search box exists only when something is listening.
          *
          * It used to render unconditionally and call an optional handler, so
          * three screens drew a search field that did nothing when typed into —
          * a control that looks like the product working and is not (R5). A
          * caller that wants search passes `onQueryChange`; one that has not
          * built it yet shows no box, which is honest and is also the smaller
          * screen.
          */}
        {onQueryChange ? (
          <div style={{ flex: 1, minWidth: 200 }}>
            <TextField
              label={placeholder}
              labelHidden
              type="search"
              size="slim"
              placeholder={placeholder}
              value={queryValue}
              onChange={(value) => onQueryChange(value)}
            />
          </div>
        ) : null}

        {filterChoices.length > 0 ? (
          <InlineStack gap="200">
            {filterChoices.map((choice) => (
              <label
                key={choice.key}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: SPACE['100'],
                  maxWidth: '100%',
                  fontSize: 13,
                  color: color('textSecondary'),
                }}
              >
                <span>{choice.label}</span>
                <select
                  aria-label={choice.label}
                  defaultValue=""
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value) return;
                    choice.onSelect(value);
                    event.target.value = '';
                  }}
                  style={{
                    font: 'inherit',
                    fontSize: 13,
                    // As wide as its longest option otherwise, and a blog may be called anything.
                    minWidth: 0,
                    maxWidth: 240,
                    padding: `${SPACE['100']} ${SPACE['200']}`,
                    borderRadius: RADIUS['200'],
                    border: `1px solid ${color('border')}`,
                    background: color('surface'),
                    color: color('text'),
                  }}
                >
                  <option value="">{t('list.filters.add')}</option>
                  {choice.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </InlineStack>
        ) : null}
      </div>

      {appliedFilters.length > 0 ? (
        <div style={{ padding: `0 ${SPACE['200']} ${SPACE['200']}` }}>
          <InlineStack gap="200">
            {appliedFilters.map((filter) => (
              <Tag key={filter.key} onRemove={filter.onRemove}>
                {filter.label}
              </Tag>
            ))}
            {onClearAll ? (
              <Button variant="tertiary" size="slim" onClick={onClearAll}>
                {t('list.filters.clearAll')}
              </Button>
            ) : null}
          </InlineStack>
        </div>
      ) : null}
    </div>
  );
}
