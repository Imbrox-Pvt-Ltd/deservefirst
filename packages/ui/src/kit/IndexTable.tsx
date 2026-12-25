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

import { Children, createContext, useContext, type MouseEvent, type ReactNode } from 'react';

import { Icon } from '../components/icons';
import { useTranslate } from '../i18n/provider';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { Menu } from './Menu';
import { Text } from './Text';

export interface IndexTableHeading {
  readonly title: string;
  /** The title is read out, not shown. */
  readonly unlabelled?: boolean;
  /** Right-aligns the column. For money and counts, which read from the right. */
  readonly alignment?: 'start' | 'end';
  /**
   * This column takes the room the others leave. They are as wide as what is in
   * them, so a day or a state does not float in the middle of an empty column.
   */
  readonly grows?: boolean;
  /**
   * Makes the heading a sort control. Drawn only when `onSort` is also given —
   * a heading that looks sortable and does nothing is the dead-control shape
   * this kit already refuses on search boxes and bulk checkboxes.
   */
  readonly sortable?: boolean;
  /** The direction this column is sorted, when it is the active one. */
  readonly sorted?: 'asc' | 'desc' | null;
  readonly onSort?: () => void;
  /** Not drawn, and neither is this cell of any row. */
  readonly hidden?: boolean;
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
/** The names of the columns, and the one a cell stands in. */
type Column = Pick<IndexTableHeading, 'title' | 'grows' | 'hidden'>;
const Columns = createContext<readonly Column[]>([]);
const NO_COLUMN: Column = { title: '' };
const InColumn = createContext<Column>(NO_COLUMN);

/**
 * The widest one value may be, so a long title or an address with no spaces
 * wraps instead of pushing the columns after it off the card.
 */
const VALUE_WIDTH = 240;
/** The name of the thing has more room than what is said about it. */
const NAME_WIDTH = 460;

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
    return <div className="df-list__empty">{emptyState}</div>;
  }

  return (
    <div className="df-list">
      {/* Over the column heads rather than above them, so the rows do not jump
          down the page the moment somebody ticks a box. */}
      {hasSelection ? (
        <div className="df-list__bulk">
          <Text as="span" variant="bodySm" fontWeight="medium">
            {/* One and many are different KEYS: French has two forms here. */}
            {allSelectedProp
              ? t('list.selected.all', { count: itemCount, plural: resourceName.plural })
              : t(selectedCount === 1 ? 'list.selected.one' : 'list.selected.some', {
                  count: selectedCount,
                })}
          </Text>
          <span className="df-list__bulkwide">
            {promotedBulkActions.map((action) => (
              <Button
                key={action.content}
                size="slim"
                tone={action.destructive ? 'critical' : undefined}
                onClick={action.onAction}
              >
                {action.content}
              </Button>
            ))}
            {bulkActions.length > 0 ? (
              <Menu label={t('kit.moreActions')} icon="more" iconOnly size="slim" items={bulkActions} />
            ) : null}
          </span>
          {/* On a phone there is room for one button, so all of them are in it. */}
          {promotedBulkActions.length + bulkActions.length > 0 ? (
            <span className="df-list__bulknarrow">
              <Menu label={t('kit.moreActions')} size="slim" align="end" items={[...promotedBulkActions, ...bulkActions]} />
            </span>
          ) : null}
        </div>
      ) : null}

      <div style={{ overflowX: 'auto' }}>
        <table
          // Named, because a phone draws the rows as blocks and a table that is not
          // drawn as one loses its meaning in some browsers.
          role="table"
          className={`df-table${selectable ? ' df-table--picks' : ''}`}>
          {/* Announced on arrival, so a screen reader says what the table is
              and how big it is before reading any of it. */}
          <caption className="df-visually-hidden">
            {total ?? itemCount} {(total ?? String(itemCount)) === '1' ? resourceName.singular : resourceName.plural}
          </caption>

          <thead role="rowgroup">
            <tr role="row">
              {selectable ? (
                <th scope="col" role="columnheader" className="df-table__pick">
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
                if (heading.hidden) return null;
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
                    role="columnheader"
                    aria-sort={ariaSort}
                    className={heading.grows ? 'df-table__grows' : undefined}
                    style={{ textAlign: heading.alignment === 'end' ? 'end' : 'start' }}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={heading.onSort}
                        className="df-table__sort"
                      >
                        {heading.title}
                        {sorted ? (
                          <Icon name={sorted === 'desc' ? 'arrow-down' : 'arrow-up'} size={12} />
                        ) : null}
                      </button>
                    ) : heading.unlabelled ? (
                      <span className="df-visually-hidden">{heading.title}</span>
                    ) : (
                      heading.title
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody role="rowgroup">
            <Selection.Provider value={{ selectable, onSelectionChange }}>
              <Columns.Provider value={headings}>{children}</Columns.Provider>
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
  const columns = useContext(Columns);
  const t = useTranslate();

  return (
    <tr
      role="row"
      // `aria-selected` rather than colour alone, so the state is audible.
      aria-selected={selected || undefined}
      onClick={onClick}
      className={onClick ? 'df-table__opens' : undefined}
    >
      {selectable ? (
        <td
          role="cell"
          className="df-table__pick"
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
      {Children.map(Children.toArray(children), (cell, at) =>
        columns[at]?.hidden ? null : <InColumn.Provider value={columns[at] ?? NO_COLUMN}>{cell}</InColumn.Provider>)}
    </tr>
  );
}

export interface IndexTableCellProps {
  readonly alignment?: 'start' | 'end';
  /** Marks the cell that names the row, so it becomes the row's header. */
  readonly asHeader?: boolean;
  /** False where the name of the column does not fit what is in this row's cell, so a phone does not print it. */
  readonly named?: boolean;
  /**
   * How much of a long value is drawn beside other columns; the pointer shows
   * the rest. Plain words take one line, so that every row is as high as the
   * next. `all` is for a cell with parts of its own. A phone always shows it whole.
   */
  readonly lines?: 1 | 2 | 'all';
  readonly children: ReactNode;
}

/** The whole value on the pointer, and only where some of it is cut off. */
function showCut({ currentTarget: value }: MouseEvent<HTMLElement>) {
  const cut = value.scrollWidth > value.clientWidth || value.scrollHeight > value.clientHeight;
  value.title = cut ? (value.textContent ?? '') : '';
}

function Cell({ alignment, asHeader, named = true, lines, children }: IndexTableCellProps) {
  const { title, grows } = useContext(InColumn);
  const shown = lines ?? (typeof children === 'string' || typeof children === 'number' ? 1 : 'all');
  const atEnd = alignment === 'end';
  const style = { textAlign: atEnd ? ('end' as const) : ('start' as const) };
  // On an element inside the cell: a table cell does not have to obey max-width.
  const value = (
    <div
      className={[
        'df-table__value',
        grows ? 'df-table__value--fills' : '',
        shown === 'all' ? '' : `df-table__value--${shown === 1 ? 'line' : 'lines'}`,
      ].filter(Boolean).join(' ')}
      onMouseEnter={shown === 'all' ? undefined : showCut}
      style={{ maxWidth: grows ? undefined : asHeader ? NAME_WIDTH : VALUE_WIDTH, overflowWrap: 'break-word', marginInlineStart: atEnd ? 'auto' : undefined }}
    >
      {children}
    </div>
  );

  // `scope="row"` makes a screen reader repeat the product's name as you move
  // across its row, instead of reading bare values with no subject.
  return asHeader ? (
    <th scope="row" role="rowheader" style={style}>
      {value}
    </th>
  ) : (
    <td role="cell" style={style}>
      {/* The column's heading already names it for a screen reader. */}
      {title && named ? <span className="df-table__name" aria-hidden="true">{title}</span> : null}
      {value}
    </td>
  );
}

IndexTable.Row = Row;
IndexTable.Cell = Cell;
