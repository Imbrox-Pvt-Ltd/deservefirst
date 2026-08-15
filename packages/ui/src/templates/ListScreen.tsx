/**
 * UI · templates/ListScreen.tsx
 * The list template every entity inherits (§8.3, §12.6). Saved-view tabs,
 * filter-token search, sort, column customisation, bulk selection and cursor
 * pagination — implemented once here, so a module author never builds a list.
 * All state lives in the URL (§24.3).
 * Layer: ui.
 */

import type { ReactNode } from 'react';

// Ours (ADR 0006). Imported from the kit directly rather than through
// primitives.ts, because this file IS inside the design system — going
// through the boundary from within it would be a cycle.
import { Badge, BlockStack, Button, ButtonGroup, Card, EmptySearchResult, IndexFilters, IndexTable, Page, Pagination, Text, useIndexResourceState } from '../primitives';

import type { Connection, SavedView } from '@deservefirst/contracts';

import type { ListState } from './use-list-state';
import { nameOfRow } from './row-name';
import { useTranslate } from '../i18n/provider';

export interface ListColumn<T> {
  readonly id: string;
  readonly title: string;
  readonly render: (row: T) => ReactNode;
  readonly sortable?: boolean;
}

export interface BulkAction {
  readonly id: string;
  readonly label: string;
  readonly destructive?: boolean;
  onAction(selectedIds: readonly string[], allSelected: boolean): void;
}

export interface ListScreenProps<T extends { id: string }> {
  readonly title: string;
  readonly resourceName: { singular: string; plural: string };
  readonly connection: Connection<T>;
  readonly columns: readonly ListColumn<T>[];
  readonly views: readonly SavedView[];
  readonly state: ListState;
  readonly loading?: boolean;
  readonly bulkActions?: readonly BulkAction[];
  readonly primaryAction?: { label: string; onAction(): void };
  readonly secondaryActions?: readonly { label: string; onAction(): void }[];
  readonly onRowClick?: (row: T) => void;
  readonly emptyState?: ReactNode;
  /** Facet filter choosers (status, vendor, …) — §3.10. */
  readonly filterChoices?: readonly {
    readonly key: string;
    readonly label: string;
    readonly options: readonly { label: string; value: string }[];
    onSelect(value: string): void;
  }[];
}

export function ListScreen<T extends { id: string }>({
  title,
  resourceName,
  connection,
  columns,
  views,
  state,
  loading = false,
  bulkActions = [],
  primaryAction,
  secondaryActions = [],
  onRowClick,
  emptyState,
  filterChoices = [],
}: ListScreenProps<T>) {
  const t = useTranslate();
  const rows = connection.nodes;

  const { selectedResources, allResourcesSelected, handleSelectionChange } =
    useIndexResourceState([...rows]);

  const activeView = state.query.savedViewId;
  const selectedTab = Math.max(
    0,
    views.findIndex((view) => view.id === activeView),
  );

  const visibleColumns =
    state.query.columns.length > 0
      ? columns.filter((column) => state.query.columns.includes(column.id))
      : columns;

  const appliedFilters = state.query.filters.map((filter) => ({
    key: filter.field,
    label: `${filter.field}: ${filter.value}`,
    onRemove: () => state.removeFilter(filter.field),
  }));

  return (
    <Page
      title={title}
      primaryAction={primaryAction ? { content: primaryAction.label, onAction: primaryAction.onAction } : undefined}
      secondaryActions={secondaryActions.map((action) => ({
        content: action.label,
        onAction: action.onAction,
      }))}
    >
      <BlockStack gap="400">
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
              content: t(view.name),
              onAction: () => state.selectView(view.id),
            }))}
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
            selectedItemsCount={selectedResources.length}
            allSelected={allResourcesSelected}
            onSelectionChange={handleSelectionChange}
            headings={
              visibleColumns.map((column) => ({ title: column.title })) as [
                { title: string },
                ...{ title: string }[],
              ]
            }
            promotedBulkActions={bulkActions
              .filter((action) => !action.destructive)
              .map((action) => ({
                content: action.label,
                onAction: () => action.onAction(selectedResources, allResourcesSelected === true),
              }))}
            bulkActions={bulkActions
              .filter((action) => action.destructive)
              .map((action) => ({
                content: action.label,
                destructive: true,
                onAction: () => action.onAction(selectedResources, allResourcesSelected === true),
              }))}
            emptyState={
              emptyState ?? (
                <EmptySearchResult
                  title={t('list.empty.search.title', { plural: resourceName.plural })}
                  description={t('list.empty.search.description')}
                />
              )
            }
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
                {visibleColumns.map((column) => (
                  <IndexTable.Cell key={column.id}>{column.render(row)}</IndexTable.Cell>
                ))}
              </IndexTable.Row>
            ))}
          </IndexTable>
        </Card>

        {/* Cursor pagination — never page numbers, which cannot be stable. */}
        <Pagination
          hasPrevious={connection.pageInfo.hasPreviousPage}
          hasNext={connection.pageInfo.hasNextPage}
          onPrevious={() =>
            connection.pageInfo.startCursor && state.previousPage(connection.pageInfo.startCursor)
          }
          onNext={() => connection.pageInfo.endCursor && state.nextPage(connection.pageInfo.endCursor)}
        />
      </BlockStack>
    </Page>
  );
}

/** Status pill shared by every list, so a badge means the same thing everywhere. */
export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'active' ? 'success' : status === 'draft' ? 'info' : status === 'archived' ? undefined : undefined;
  return <Badge tone={tone}>{status}</Badge>;
}

export function ColumnPicker({
  columns,
  selected,
  onChange,
}: {
  columns: readonly { id: string; title: string }[];
  selected: readonly string[];
  onChange(next: readonly string[]): void;
}) {
  // The group's own word. Plain JSX text rather than an attribute, which is why
  // the sweep that keyed this file's row labels walked past it (**B73-004**).
  const t = useTranslate();
  const isVisible = (id: string) => selected.length === 0 || selected.includes(id);
  return (
    <ButtonGroup>
      {columns.map((column) => (
        <Button
          key={column.id}
          pressed={isVisible(column.id)}
          onClick={() =>
            onChange(
              isVisible(column.id)
                ? (selected.length === 0 ? columns.map((c) => c.id) : selected).filter((id) => id !== column.id)
                : [...selected, column.id],
            )
          }
        >
          {column.title}
        </Button>
      ))}
      <Text as="span" tone="subdued" variant="bodySm">
        {t('kit.columns')}
      </Text>
    </ButtonGroup>
  );
}

