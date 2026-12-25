'use client';

/**
 * Web · components/content/EntryIndex.tsx
 * The entries of one content type, as a list like posts and pages have.
 * Layer: web.
 */

import { useMemo } from 'react';

import { ENTRY_FIELD_PREFIX, formatStoreTime, itemKind, settingsPaths, storePaths, type Connection, type SavedView } from '@deservefirst/contracts';
import { Badge, BlockStack, Text, useTranslate, type ViewActions } from '@deservefirst/ui';

import type { ContentRights, StoreClock } from '../../lib/content-admin';
import { chipFor, type FieldListData, type ListedField } from '../../lib/field-lists';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../../lib/types';
import { EntityList, type DeclaredColumn } from '../EntityList';
import { useFieldTools } from './FieldTools';
import { useBulkEdit } from './use-bulk-edit';
import { useEntryExport } from '../content-types/use-entry-export';
import { useFreshList } from './use-fresh-list';

/** Beside the name and the status, so that a row still fits. */
const FIELD_COLUMNS = 3;

const FILTERS = [
  {
    field: 'status',
    label: 'metaobject.status.title',
    options: [
      { label: 'metaobject.status.published', value: 'published' },
      { label: 'metaobject.status.draft', value: 'draft' },
    ],
  },
];

/** Only what reads as itself in a cell. A picked record would show its id. */
const showsInCell = ({ type }: ListedField) => !itemKind(type).endsWith('_reference');

export function EntryIndex({ handle, definition, connection, search, list, views, viewActions, clock, now, rights }: {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  readonly connection: Connection<MetaobjectEntryDto>;
  /** What it was asked with. */
  readonly search: string;
  readonly list: FieldListData;
  readonly views: readonly SavedView[];
  readonly viewActions: ViewActions;
  readonly clock: StoreClock;
  /** When the server drew this, so a row reads the same before and after hydration. */
  readonly now: number;
  readonly rights: ContentRights;
}) {
  const t = useTranslate();
  useFreshList(now);
  const tools = useFieldTools(list, views);
  const transfer = useEntryExport({ typeId: definition.id, typeKey: definition.type, search });
  const bulk = useBulkEdit({
    kind: 'entry',
    handle,
    rows: connection.nodes,
    rights,
    nameOf: (entry) => entry.displayName,
    fields: definition.fields.map(({ key, name, type, description, contentTypeId }) => ({
      name: key, label: name, type, description, contentTypeId: contentTypeId ?? null,
    })),
  });
  const shown = useMemo(() => {
    // The field that names an entry is the first column already.
    const naming = `${ENTRY_FIELD_PREFIX}${definition.displayNameKey}`;
    return list.fields.filter((field) => field.token !== naming && showsInCell(field)).slice(0, FIELD_COLUMNS);
  }, [list, definition.displayNameKey]);

  const columns: DeclaredColumn[] = [
    { field: 'displayName', label: 'metaobjects.column.name', defaultVisible: true, sortable: true },
    { field: 'status', label: 'metaobject.status.title', defaultVisible: true },
    ...shown.map((field) => ({
      field: field.token, label: field.name, defaultVisible: true, sortable: field.sortable && list.ready,
    })),
    { field: 'publishedAt', label: 'fieldList.column.published', defaultVisible: true, sortable: true },
  ];

  const cell = (field: ListedField, value: unknown): string => {
    if (Array.isArray(value)) return value.map((item) => cell(field, item)).join(', ') || '—';
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no');
    if (typeof value === 'object') return 'value' in value ? String(value.value) : '—';
    if (itemKind(field.type) === 'date_time') return formatStoreTime(String(value), { ...clock, withTime: true }) ?? '—';
    return String(value);
  };

  const renderers = {
    status: (entry: MetaobjectEntryDto) => {
      const waits = entry.status === 'published' && entry.publishedAt !== null && Date.parse(entry.publishedAt) > now;
      return (
        <BlockStack gap="50">
          <div>
            <Badge tone={entry.status === 'published' && !waits ? 'success' : 'info'}>
              {t(`metaobject.status.${waits ? 'scheduled' : entry.status}`)}
            </Badge>
          </div>
          {waits ? (
            <Text as="span" tone="subdued" variant="bodySm">
              {t('metaobject.schedule.from', { date: formatStoreTime(entry.publishedAt, { ...clock, withTime: true }) ?? '' })}
            </Text>
          ) : null}
        </BlockStack>
      );
    },
    publishedAt: (entry: MetaobjectEntryDto) => formatStoreTime(entry.publishedAt, { ...clock, withTime: false }) ?? '—',
    ...Object.fromEntries(
      shown.map((field) => [
        field.token,
        (entry: MetaobjectEntryDto) => cell(field, entry.values[field.token.slice(ENTRY_FIELD_PREFIX.length)]),
      ]),
    ),
  };

  return (
    <>
      {bulk.note}
      {transfer.note}
      <EntityList<MetaobjectEntryDto>
        key={bulk.round}
        title={definition.name}
        handle={handle}
        urlSegment={`content/metaobjects/entries/${encodeURIComponent(definition.type)}`}
        resourceName={{ singular: 'fieldList.entry', plural: 'fieldList.entries' }}
        columns={columns}
        filters={FILTERS}
        connection={connection}
        views={views}
        viewActions={viewActions}
        createLabel={rights.manage ? 'metaobject.entry.add' : undefined}
        backAction={{ label: 'nav.store.metaobjects', url: storePaths.metaobjects(handle) }}
        secondaryActions={rights.define ? [{ label: 'fieldList.type', href: settingsPaths.metaobjectDefinition(handle, definition).slice(`${storePaths.root(handle)}/`.length) }] : []}
        moreActions={[
          { content: t('entryImport.export'), icon: 'download', onAction: transfer.run },
          ...(rights.manage
            ? [{ content: t('entryImport.import'), icon: 'upload' as const, url: `${storePaths.metaobjectEntries(handle, definition.type)}/import` }]
            : []),
        ]}
        renderers={renderers}
        rowsLink
        {...tools.bar}
        moreSorts={tools.sorts.filter(({ id }) => !shown.some(({ token }) => token === id))}
        filterLabel={(filter) => chipFor(list.fields, filter, t)}
        bulkActions={[...bulk.publish, ...bulk.hide, ...bulk.setField, ...bulk.remove]}
      />
      {bulk.dialogs}
      {tools.dialog}
    </>
  );
}
