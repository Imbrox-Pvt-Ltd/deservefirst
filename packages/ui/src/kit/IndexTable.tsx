'use client';

/**
 * UI · kit/IndexTable.tsx
 * The list of things — products, orders, customers.
 *
 * A REAL `<table>`, with `<th scope="col">` and a caption. A grid of divs looks
 * identical and throws away everything a screen reader does with tables:
 * announcing the column when you move across, the row when you move down, and
 * the dimensions when you arrive. On a screen whose entire job is comparing
 * rows, that is the feature.
 *
 * Selection lives OUTSIDE this component, in `useIndexResourceState`. A table
 * that owns its own selection cannot have it cleared by the thing that reloads
 * the rows, and "delete" acting on a stale set is the worst version of that.
 *
 * Row click is a convenience, never the only way in. The first cell of each row
 * should contain a real link, or the row is unreachable by keyboard — a click
 * handler on a `<tr>` is invisible to anyone not using a mouse.
 * Layer: ui.
 */

import { createContext, useContext, type ReactNode } from 'react';

import { color } from '../system/colors';
import { useTranslate } from '../i18n/provider';
import { SPACE, TYPE } from '../system/scales';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { InlineStack } from './Stack';
import { Text } from './Text';

export interface IndexTableHeading {
  readonly title: string;
  /** Right-aligns the column. For money and counts, which read from the right. */
  readonly alignment?: 'start' | 'end';
  /**
   * Makes the heading a sort control. Drawn only when `onSort` is also given —
   * a heading that looks sortable and does nothing is the dead-control shape
   * this kit already refuses on search boxes and bulk checkboxes.
   */
  readonly sortable?: boolean;
  /** The direction this column is sorted, when it is the active one. */
  readonly sorted?: 'asc' | 'desc' | null;
  readonly onSort?: () => void;
}

export interface IndexTableBulkAction {
  readonly content: string;
  readonly onAction: () => void;
  readonly destructive?: boolean;
}

export interface IndexTableProps {
  readonly resourceName: { readonly singular: string; readonly plural: string };
  readonly itemCount: number;
  /** How many there are beyond this page, for whoever hears the table read out. */
  readonly total?: string;
  /**
   * How many rows are ticked. A NUMBER, always.
   *
   * This used to accept the literal `'All'` as a sentinel meaning "everything",
   * which read as copy and was not: translating it would have changed a value
   * the component switches on, and the type refused it — which is how B20-005
   * was found. "Everything is selected" is a boolean fact, so it is a boolean.
   */
  readonly selectedItemsCount?: number;
  /** True when the selection covers every row, including ones not on this page. */
  readonly allSelected?: boolean;
  readonly onSelectionChange?: (mode: 'page' | 'all' | 'single', selected: boolean, id?: string) => void;
  readonly headings: readonly IndexTableHeading[];
  readonly promotedBulkActions?: readonly IndexTableBulkAction[];
  readonly bulkActions?: readonly IndexTableBulkAction[];
  readonly emptyState?: ReactNode;
  readonly loading?: boolean;
  /**
   * Off for a table nobody acts on in bulk — a read-only summary. Selection
   * columns on a table with no bulk actions are a column of dead controls.
   */
  readonly selectable?: boolean;
  readonly children: ReactNode;
}

/**
 * Selection, shared from the table to its rows.
 *
 * Context rather than a prop on every row, because the header and the body must
 * agree about whether a selection column exists AT ALL. When they disagreed the
 * header drew a checkbox column the rows did not, so every cell rendered one
 * column to the left of its heading — prices under "Vendor" — and the table
 * still looked plausible enough to ship.
 */
interface SelectionContext {
  readonly selectable: boolean;
  readonly onSelectionChange?: (mode: 'page' | 'all' | 'single', selected: boolean, id?: string) => void;
}

const Selection = createContext<SelectionContext>({ selectable: false });

const cellStyle = {
  padding: `${SPACE['300']} ${SPACE['400']}`,
  fontSize: TYPE.bodyMd.fontSize,
  lineHeight: TYPE.bodyMd.lineHeight,
  color: color('text'),
  borderBlockEnd: `1px solid ${color('border')}`,
  textAlign: 'start' as const,
  verticalAlign: 'middle' as const,
};

/**
 * The widest one value may be, so a long title or an address with no spaces
 * wraps instead of pushing the columns after it off the card.
 */
const VALUE_WIDTH = 240;

export function IndexTable({
  resourceName,
  itemCount,
  total,
  selectedItemsCount = 0,
  allSelected: allSelectedProp = false,
  onSelectionChange,
  headings,
  promotedBulkActions = [],
  bulkActions = [],
  emptyState,
  selectable: selectableProp,
  children,
}: IndexTableProps) {
  const t = useTranslate();
  const selectedCount = allSelectedProp ? itemCount : selectedItemsCount;
  const hasSelection = selectedCount > 0;
  const allSelected = allSelectedProp || (itemCount > 0 && selectedCount === itemCount);
  const selectable = selectableProp ?? Boolean(onSelectionChange);

  if (itemCount === 0 && emptyState) {
    return <div style={{ padding: SPACE['1000'] }}>{emptyState}</div>;
  }

  return (
    <div>
      {/**
       * The bulk bar replaces the header row rather than appearing above it, so
       * the table does not jump down the page the moment somebody ticks a box.
       */}
      {hasSelection ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: SPACE['300'],
            padding: `${SPACE['200']} ${SPACE['400']}`,
            background: color('surfaceSelected'),
            borderBlockEnd: `1px solid ${color('border')}`,
          }}
        >
          <Text as="span" variant="bodyMd" fontWeight="medium">
            {/**
              * One and many are different KEYS, not one string with a count in
              * it. English gets away with "1 selected"; French does not —
              * `1 sélectionnés` is what a single interpolated template produced
              * here, and it is wrong in the language, not just unidiomatic.
              * The same shape `FilesLibrary` already uses for its own count.
              */}
            {allSelectedProp
              ? t('list.selected.all', { count: itemCount, plural: resourceName.plural })
              : t(selectedCount === 1 ? 'list.selected.one' : 'list.selected.some', {
                  count: selectedCount,
                })}
          </Text>
          <InlineStack gap="200">
            {[...promotedBulkActions, ...bulkActions].map((action) => (
              <Button
                key={action.content}
                size="slim"
                tone={action.destructive ? 'critical' : undefined}
                onClick={action.onAction}
              >
                {action.content}
              </Button>
            ))}
          </InlineStack>
        </div>
      ) : null}

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          {/* Announced on arrival, so a screen reader says what the table is
              and how big it is before reading any of it. */}
          <caption
            style={{
              position: 'absolute',
              width: 1,
              height: 1,
              overflow: 'hidden',
              clip: 'rect(0 0 0 0)',
            }}
          >
            {total ?? itemCount} {(total ?? String(itemCount)) === '1' ? resourceName.singular : resourceName.plural}
          </caption>

          <thead>
            <tr>
              {selectable ? (
                <th scope="col" style={{ ...cellStyle, width: 44 }}>
                  <Checkbox
                    /**
                     * A key with the resource name as a VALUE, never a
                     * template literal (**B73-004**). `` `Select all ${plural}` ``
                     * hard-codes an English word order as well as English
                     * words, and it hides from a sweep for `label="…"` by not
                     * being a string literal at all.
                     */
                    label={t('kit.selectAll', { plural: resourceName.plural })}
                    labelHidden
                    checked={allSelected}
                    // Neither on nor off when some but not all are picked —
                    // showing it unchecked claims nothing is selected.
                    indeterminate={hasSelection && !allSelected}
                    onChange={(checked) => onSelectionChange?.('page', checked)}
                  />
                </th>
              ) : null}

              {headings.map((heading, at) => {
                const sortable = Boolean(heading.sortable && heading.onSort);
                const sorted = heading.sorted ?? null;
                /**
                 * `aria-sort` belongs on the header cell, not the button: a
                 * screen reader reads the column header as it moves across,
                 * and that is the moment the direction has to be audible.
                 * The arrows are decoration for the same reason the bulk
                 * bar's count is a word — colour and a glyph are not a state.
                 */
                const ariaSort = sortable
                  ? sorted === 'asc'
                    ? 'ascending'
                    : sorted === 'desc'
                      ? 'descending'
                      : 'none'
                  : undefined;

                return (
                  <th
                    // By place: a merchant may name two columns alike.
                    key={at}
                    scope="col"
                    aria-sort={ariaSort}
                    style={{
                      ...cellStyle,
                      textAlign: heading.alignment === 'end' ? 'end' : 'start',
                      fontSize: TYPE.bodySm.fontSize,
                      fontWeight: 600,
                      color: color('textSecondary'),
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={heading.onSort}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: SPACE['100'],
                          border: 0,
                          padding: 0,
                          background: 'transparent',
                          color: 'inherit',
                          font: 'inherit',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {heading.title}
                        {sorted ? (
                          <span aria-hidden="true">{sorted === 'desc' ? '↓' : '↑'}</span>
                        ) : null}
                      </button>
                    ) : (
                      heading.title
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            <Selection.Provider value={{ selectable, onSelectionChange }}>
              {children}
            </Selection.Provider>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface IndexTableRowProps {
  readonly id: string;
  readonly position: number;
  readonly selected?: boolean;
  readonly onClick?: () => void;
  /** Names the row for its selection checkbox — "Select Linen Shirt". */
  readonly accessibilityLabel?: string;
  readonly children: ReactNode;
}

function Row({
  id,
  selected,
  onClick,
  accessibilityLabel,
  children,
}: IndexTableRowProps) {
  // From the table, so a row can never disagree with the header about how many
  // columns there are.
  const { selectable, onSelectionChange } = useContext(Selection);
  const t = useTranslate();

  return (
    <tr
      // `aria-selected` rather than colour alone, so the state is audible.
      aria-selected={selected || undefined}
      onClick={onClick}
      style={{
        background: selected ? color('surfaceSelected') : 'transparent',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {selectable ? (
        <td
          style={{ ...cellStyle, width: 44 }}
          // The checkbox is its own control; clicking it must not also trigger
          // the row's navigation.
          onClick={(event) => event.stopPropagation()}
        >
          <Checkbox
            /**
             * The last resort, and the one a sweep for copy attributes walks
             * straight past: a FALLBACK, on a prop called `label` rather than
             * `accessibilityLabel` (**B73-004**). A screen that gives its rows
             * a name never reaches this — `ListScreen` does — but a table used
             * directly does, and the id is what tells two of these apart, so it
             * stays as a value.
             */
            label={accessibilityLabel ?? t('kit.selectRow.item', { id })}
            labelHidden
            checked={Boolean(selected)}
            onChange={(checked) => onSelectionChange?.('single', checked, id)}
          />
        </td>
      ) : null}
      {children}
    </tr>
  );
}

export interface IndexTableCellProps {
  readonly alignment?: 'start' | 'end';
  /** Marks the cell that names the row, so it becomes the row's header. */
  readonly asHeader?: boolean;
  readonly children: ReactNode;
}

function Cell({ alignment, asHeader, children }: IndexTableCellProps) {
  const atEnd = alignment === 'end';
  const style = { ...cellStyle, textAlign: atEnd ? ('end' as const) : ('start' as const) };
  // On an element inside the cell: a table cell does not have to obey max-width.
  const value = (
    <div style={{ maxWidth: VALUE_WIDTH, overflowWrap: 'break-word', marginInlineStart: atEnd ? 'auto' : undefined }}>
      {children}
    </div>
  );

  // `scope="row"` makes a screen reader repeat the product's name as you move
  // across its row, instead of reading bare values with no subject.
  return asHeader ? (
    <th scope="row" style={{ ...style, fontWeight: 500 }}>
      {value}
    </th>
  ) : (
    <td style={style}>{value}</td>
  );
}

IndexTable.Row = Row;
IndexTable.Cell = Cell;
