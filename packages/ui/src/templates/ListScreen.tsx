/**
 * UI · templates/ListScreen.tsx
 * The list template every entity inherits (§8.3, §12.6). Saved views,
 * filter-token search, sort, choice of columns, bulk selection and cursor
 * pagination — implemented once here, so a module author never builds a list.
 * All state lives in the URL (§24.3).
 * Layer: ui.
 */

import { useEffect, type ReactNode } from 'react';

// Ours (ADR 0006). Imported from the kit directly rather than through
// primitives.ts, because this file IS inside the design system — going
// through the boundary from within it would be a cycle.
import { appLink } from '../components/app-link';
import { BlockStack, Card, EmptySearchResult, IndexFilters, IndexTable, Page, Pagination, Text, useIndexResourceState } from '../primitives';

import { serializeListQuery, type Connection, type FilterToken, type SavedView, type SortSpec } from '@deservefirst/contracts';

import type { FilterAction, PageAction } from '../primitives';
import type { ListState } from './use-list-state';
import { nameOfRow } from './row-name';
import { visibleColumns as columnsForToken } from './column-visibility';
import { nextSort, sortDirectionFor } from './list-sort';
import { appliedFilterLabel } from './applied-filter-label';
import { listCount } from './list-count';
import { listIsNarrowed } from './list-empty';
import { useOwnViews, type ViewActions } from './own-views';
import { useTranslate } from '../i18n/provider';

export {
  NO_LIST_COLUMNS,
  columnIsVisible,
  columnSelectionToken,
  isDefaultColumnSelection,
  isNoColumnSelection,
  toggleColumn,
  visibleColumns,
} from './column-visibility';
export { ariaSortFor, nextSort, sortDirectionFor } from './list-sort';
export type { ListSort, ListSortDirection } from './list-sort';
export { appliedFilterLabel } from './applied-filter-label';
export type { AppliedFilterChoice, AppliedFilterToken } from './applied-filter-label';
export type { ViewActions, ViewResult } from './own-views';
export { listIsNarrowed } from './list-empty';
export type { ListEmptyQuery, ListEmptyView } from './list-empty';

export interface ListColumn<T> {
  readonly id: string;
  readonly title: string;
  readonly render: (row: T) => ReactNode;
  readonly sortable?: boolean;
  /** Pictures need no word over them; it is still read out, and offered with the columns. */
  readonly unlabelled?: boolean;
  /** This column names the row: it is what leads to it. The first one, unless another says so. */
  readonly names?: boolean;
  /** Takes the room the others leave. The naming column does, unless another says so. */
  readonly grows?: boolean;
  /** How much of a long value is drawn. See `IndexTable.Cell`; a name takes one line. */
  readonly lines?: 1 | 2 | 'all';
}

export interface BulkAction {
  readonly id: string;
  readonly label: string;
  readonly destructive?: boolean;
  /** `clear` unticks the rows, for when it has worked. */
  onAction(selectedIds: readonly string[], allSelected: boolean, clear: () => void): void;
}

export interface ListScreenProps<T extends { id: string }> {
  readonly title: string;
  readonly resourceName: { singular: string; plural: string };
  readonly connection: Connection<T>;
  readonly columns: readonly ListColumn<T>[];
  readonly views: readonly SavedView[];
  /** Lets a person keep views of their own. Without it no control for them is drawn. */
  readonly viewActions?: ViewActions;
  readonly state: ListState;
  readonly loading?: boolean;
  readonly bulkActions?: readonly BulkAction[];
  /** For a list that is reached from another screen rather than from the rail. */
  readonly backAction?: { readonly content: string; readonly url: string };
  readonly primaryAction?: { label: string; onAction(): void };
  /** Behind "More actions" in the header. */
  readonly moreActions?: readonly PageAction[];
  readonly secondaryActions?: readonly { label: string; onAction(): void }[];
  readonly onRowClick?: (row: T) => void;
  /**
   * Where a row leads. Its first cell becomes a link to it, which is what the
   * keyboard, a screen reader and a new tab can use; a click on a `<tr>` is not.
   */
  readonly rowHref?: (row: T) => string;
  readonly emptyState?: ReactNode;
  /** Facet filter choosers (status, vendor, …) — §3.10. */
  readonly filterChoices?: readonly {
    readonly key: string;
    readonly label: string;
    readonly options: readonly { label: string; value: string }[];
    onSelect(value: string): void;
  }[];
  /** Ways to narrow that open something of their own. They write to the address too. */
  readonly filterActions?: readonly FilterAction[];
  /** Said under the list of filters. */
  readonly filterNote?: ReactNode;
  /** The order the rows come in when the address names none, so its head can say so. */
  readonly defaultSort?: SortSpec;
  /** What else the rows can be sorted by, that is no column here. */
  readonly moreSorts?: readonly { readonly id: string; readonly label: string }[];
  /** What the chip of a condition set there says. Null for one it does not know. */
  readonly filterLabel?: (filter: FilterToken) => string | null;
}

export function ListScreen<T extends { id: string }>({
  title,
  resourceName,
  connection,
  columns,
  views,
  viewActions,
  state,
  loading = false,
  bulkActions = [],
  backAction,
  primaryAction,
  secondaryActions = [],
  moreActions,
  onRowClick,
  rowHref,
  emptyState,
  filterChoices = [],
  filterActions,
  filterNote,
  defaultSort,
  moreSorts = [],
  filterLabel,
}: ListScreenProps<T>) {
  const t = useTranslate();
  const rows = connection.nodes;

  const { selectedResources, allResourcesSelected, handleSelectionChange, clearSelection } =
    useIndexResourceState([...rows]);

  const ownViews = useOwnViews(views, state, viewActions);

  /** Another search, filter, tab or page is another list: nothing in it is picked yet. */
  const asked = serializeListQuery(state.query).toString();
  useEffect(() => clearSelection(), [asked, clearSelection]);

  const activeView = state.query.savedViewId;
  const selectedTab = Math.max(
    0,
    views.findIndex((view) => view.id === activeView),
  );

  /**
   * Empty `selectedColumns` is the default — every column, clean URL.
   * The none-token is the other empty: no columns, and it stays that way
   * across a reload (**B82-035**).
   */
  const visibleColumns = columnsForToken(columns, state.query.columns);
  /** The name of a row leads to it, so it stays when the others are taken away. */
  const naming = columns.find((column) => column.names) ?? columns[0];
  const sort = state.query.sort ?? defaultSort ?? null;
  const nameAt = Math.max(0, visibleColumns.findIndex((column) => column.names));
  const growsAt = visibleColumns.some((column) => column.grows) ? -1 : nameAt;

  /**
   * The chip says what the chooser said, not the token the URL stores.
   *
   * `filterChoices` already carry the merchant's words — the products list
   * hands Status / Active, and a French seat hands Statut / Actif. Building
   * `${filter.field}: ${filter.value}` threw those away, so applying Active
   * left a chip that read `status: active` beside a column that already
   * said Active. The URL still holds the wire token; only the chip changes.
   */
  const appliedFilters = state.query.filters.map((filter) => ({
    key: `${filter.field}${filter.operator}`,
    label: filterLabel?.(filter) ?? appliedFilterLabel(filter, filterChoices, (name, value) => t('kit.about', { name, value })),
    choiceKey: filter.field,
    value: filter.value,
    onRemove: () => state.removeFilter(filter.field, filter.operator),
  }));

  /**
   * "None yet" and "none match" are different answers (**§3.3.1**).
   *
   * The default used to be the search-empty sentence for every empty list.
   * Callers that passed their own `emptyState` already split the two; the
   * products list does not, so a store with no products was told to change
   * filters it had not set. A caller that still passes `emptyState` keeps
   * full control.
   */
  const narrowed = listIsNarrowed(state.query, views);
  const asksInside = !emptyState && !narrowed && !loading && rows.length === 0;
  const defaultEmptyState = narrowed ? (
    <EmptySearchResult
      art="search"
      title={t('list.empty.filtered', { plural: resourceName.plural })}
      description={t('list.empty.search.description')}
      // Words typed over a tab go first; an empty tab leads back to the whole list.
      action={{ label: t('list.filters.clear'), onAction: () => state.selectView(state.narrowed ? state.query.savedViewId : null) }}
    />
  ) : (
    <EmptySearchResult
      art="empty"
      title={t('list.empty', { plural: resourceName.plural })}
      description={t('list.empty.description', { plural: resourceName.plural })}
      action={primaryAction ? { ...primaryAction, primary: true } : undefined}
    />
  );

  return (
    <Page
      title={title}
      // A table uses whatever width there is.
      fullWidth
      backAction={backAction}
      moreActions={moreActions}
      // An empty list asks for the first one in its middle; the same button twice asks which.
      primaryAction={primaryAction && !asksInside ? { content: primaryAction.label, onAction: primaryAction.onAction } : undefined}
      secondaryActions={secondaryActions.map((action) => ({
        content: action.label,
        onAction: action.onAction,
      }))}
    >
      <BlockStack gap="400">
        {ownViews.dialog}
        <Card padding="0">
          <IndexFilters
            queryValue={state.query.text}
            queryPlaceholder={t('list.search', { plural: resourceName.plural })}
            onQueryChange={(value) => state.setText(value)}
            onClearAll={() => state.clearFilters()}
            appliedFilters={appliedFilters}
            filterChoices={filterChoices}
            tabs={views.map((view) => ({
              id: view.id,
              /**
               * A built-in view's name is a KEY; a merchant's saved view is a
               * name they typed. `t()` returns anything it does not recognise
               * unchanged, so one call serves both without the template having
               * to know which kind it is holding.
               */
              content: view.shared ? t(view.name) : view.name,
              actions: ownViews.actionsFor(view),
            }))}
            onCreateView={ownViews.onCreateView}
            onSaveView={ownViews.onSaveView}
            narrowed={state.narrowed || ownViews.sortChanged}
            onCancel={() => state.selectView(activeView)}
            sort={{
              options: [
                ...columns
                  .filter((column) => column.sortable === true)
                  .map((column) => ({ id: column.id, label: column.title })),
                ...moreSorts,
              ],
              selected: sort?.field ?? null,
              direction: sort?.direction ?? 'asc',
              inHeads: moreSorts.length === 0,
              onChange: (field, direction) => state.setSort({ field, direction }),
              onReset: state.query.sort ? () => state.setSort(null) : undefined,
            }}
            filterActions={filterActions}
            filterNote={filterNote}
            columns={{
              columns: columns.map((column) => ({ id: column.id, title: column.title, fixed: column === naming })),
              selected: state.query.columns,
              onChange: (next) => state.setColumns(next),
            }}
            selected={selectedTab}
            onSelect={(index) => state.selectView(views[index]?.id ?? null)}
            loading={loading}
          />

          <IndexTable
            resourceName={resourceName}
            /**
             * Selection only where something can act on it.
             *
             * `IndexTable` says it plainly: a selection column on a table with
             * no bulk actions is a column of dead controls. This screen never
             * asked, so every list drew one whether or not anything could be
             * done with what you picked.
             */
            selectable={bulkActions.length > 0}
            itemCount={rows.length}
            total={listCount(connection)}
            selectedItemsCount={selectedResources.length}
            allSelected={allResourcesSelected}
            onSelectionChange={handleSelectionChange}
            headings={visibleColumns.map((column, at) => ({
              title: column.title,
              unlabelled: column.unlabelled,
              grows: column.grows ?? at === growsAt,
              /**
               * Sort lives on the heading, and only when the column asked
               * for it. `sortable` was declared on `ListColumn` and read by
               * nobody — products and orders marked columns sortable, the
               * URL already carried `order`, and the template never called
               * `setSort`. A merchant who wanted title A–Z had to type the
               * query string.
               */
              sortable: column.sortable === true,
              sorted: sortDirectionFor(column.id, sort),
              onSort: column.sortable
                ? () => state.setSort(nextSort(sort, column.id))
                : undefined,
            }))}
            promotedBulkActions={bulkActions
              .filter((action) => !action.destructive)
              .map((action) => ({
                content: action.label,
                onAction: () => action.onAction(selectedResources, allResourcesSelected === true, clearSelection),
              }))}
            bulkActions={bulkActions
              .filter((action) => action.destructive)
              .map((action) => ({
                content: action.label,
                destructive: true,
                onAction: () => action.onAction(selectedResources, allResourcesSelected === true, clearSelection),
              }))}
            emptyState={emptyState ?? defaultEmptyState}
          >
            {rows.map((row, index) => (
              <IndexTable.Row
                id={row.id}
                key={row.id}
                position={index}
                /**
                 * What the row's checkbox is CALLED to a screen reader.
                 *
                 * Without this it fell back to the id, so every row in every
                 * list was announced as "Select item 6daa1017-6a16-410f-…".
                 * Thirty rows of that is thirty indistinguishable controls.
                 *
                 * The position fallback is a KEY now rather than the English
                 * `row 4` this template used to build (**B73-004**): the row's
                 * own title is the merchant's and passes through untranslated,
                 * and the word for "row" is ours and does not.
                 */
                accessibilityLabel={t('kit.selectRow', {
                  name: nameOfRow(row) ?? t('kit.row.position', { position: index + 1 }),
                })}
                selected={selectedResources.includes(row.id)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {visibleColumns.map((column, at) => (
                  <IndexTable.Cell key={column.id} asHeader={at === nameAt} lines={column.lines ?? (at === nameAt ? 1 : undefined)}>
                    {at === nameAt && rowHref ? (
                      <a className="df-rowlink" {...appLink(rowHref(row), onRowClick && (() => onRowClick(row)))}>
                        {column.render(row) || nameOfRow(row)}
                      </a>
                    ) : (
                      column.render(row)
                    )}
                  </IndexTable.Cell>
                ))}
              </IndexTable.Row>
            ))}
          </IndexTable>
          {rows.length > 0 ? (
            <div className="df-list__foot">
              <Text as="span" variant="bodySm" tone="subdued">
                {t('list.count', {
                  count: listCount(connection),
                  items: listCount(connection) === '1' ? resourceName.singular : resourceName.plural,
                })}
              </Text>
              {/* Cursor pagination — never page numbers, which cannot be stable.
                  One page needs no arrows. */}
              {connection.pageInfo.hasPreviousPage || connection.pageInfo.hasNextPage ? (
                <Pagination
                  hasPrevious={connection.pageInfo.hasPreviousPage}
                  hasNext={connection.pageInfo.hasNextPage}
                  onPrevious={() =>
                    connection.pageInfo.startCursor && state.previousPage(connection.pageInfo.startCursor)
                  }
                  onNext={() => connection.pageInfo.endCursor && state.nextPage(connection.pageInfo.endCursor)}
                />
              ) : null}
            </div>
          ) : null}
        </Card>
      </BlockStack>
    </Page>
  );
}

/**
 * There is deliberately no `StatusBadge` here (**B82-030**).
 *
 * One was exported from this spot: `StatusBadge({ status }: { status: string })`
 * rendering `<Badge>{status}</Badge>` — the wire's own word, with no `t` in
 * scope and no `'use client'` to put one there. It had zero call sites on every
 * branch, so it was dead; the reason to remove it rather than leave it is that
 * it was the exact shape **B82-019** had just been fixed out of, sitting in the
 * design system where the next person needing a status pill would find it and
 * copy it back in.
 *
 * Nor is it replaced with a corrected version, and that is the harder half of
 * the decision. A correct one cannot take `status` alone: `active` is
 * « Actif » for an endpoint and « Active » for a store, so the vocabulary is a
 * property of the FIELD, not of the value. `EntityList` already resolves that
 * per field through `statusNamespaces` — a second implementation here would
 * either take the namespace too and duplicate `renderValue` (two mechanisms for
 * one question, free to drift), or omit it and flatten fifteen vocabularies
 * into one, which is the defect with a nicer signature.
 *
 * If the kit should own this, the shape is a component that REQUIRES its
 * namespace and an `EntityList` that delegates to it — one mechanism, moved,
 * not copied. That crosses into `apps/web` and is not this pod's to make
 * unilaterally. Until then the honest state is: no badge here, and this note
 * so the gap reads as a decision rather than an omission.
 */
