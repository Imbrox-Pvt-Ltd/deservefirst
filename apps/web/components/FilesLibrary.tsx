'use client';

/**
 * Web · components/FilesLibrary.tsx
 * The media library: a list or a grid, narrowed by search and filters, with
 * uploads by button or by dropping files anywhere on it.
 *
 * Everything that decides which files are shown lives in the URL, so a filtered
 * library can be linked to and the back button returns to it. An uploaded file
 * appears because the list was read again, never because it was added here.
 * Layer: web.
 */

import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  EmptyState,
  IndexFilters,
  IndexTable,
  InlineStack,
  Page,
  Pagination,
  RADIUS,
  Select,
  Text,
  Checkbox,
  color,
  useIndexResourceState,
  useTranslate,
} from '@deservefirst/ui';
import { storePaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

import { setFilesStatus } from '../app/actions/media-library';
import {
  ALTS,
  KINDS,
  SIZES,
  SORTS,
  USED_IN,
  failureText,
  formatOf,
  searchOf,
  pluralOf,
  sizePlural,
  sizeText,
  type FileLimitsDto,
  type FilePageDto,
  type LibraryView,
} from '../lib/media';
import { CopyLink } from './CopyLink';
import { DeleteFiles } from './DeleteFiles';
import { FileDetails } from './FileDetails';
import { DropArea, FileThumb, UploadButton, UploadList } from './FileParts';
import { useUploads } from './use-uploads';
import { useStoreTime } from './StoreTime';

const TABS = [
  { id: 'ready', key: 'files.tab.all' },
  { id: 'archived', key: 'files.tab.archived' },
] as const;

/** Each filter's values and the start of their catalogue keys. */
const FILTERS = [
  { field: 'kind', values: KINDS },
  { field: 'size', values: Object.keys(SIZES) },
  { field: 'usedIn', values: USED_IN },
  { field: 'alt', values: ALTS },
] as const;

export interface FilesLibraryProps {
  readonly handle: string;
  readonly locale: string;
  readonly view: LibraryView;
  readonly files: FilePageDto;
  readonly limits: FileLimitsDto;
  /** The places this store has, for the "used in" filter. */
  readonly usedInChoices: readonly LibraryView['usedIn'][];
  /** True when this seat may upload, describe, archive and delete. */
  readonly canManage: boolean;
}

export function FilesLibrary({ handle, locale, view, files, limits, usedInChoices, canManage }: FilesLibraryProps) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(view.query);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<readonly string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selection = useIndexResourceState(files.items);
  const { selectedResources: selected, clearSelection } = selection;

  const refresh = () => startTransition(() => router.refresh());
  const queue = useUploads({ handle, limits, onUploaded: refresh });

  const latest = useRef(view);
  latest.current = view;
  const go = (part: Partial<LibraryView>) => {
    // Any narrowing starts again at the first page: page 4 of another list is nowhere.
    const query = searchOf({ ...latest.current, page: 1, ...part });
    clearSelection();
    startTransition(() => router.push(`${storePaths.files(handle)}${query ? `?${query}` : ''}`));
  };

  // The box follows the URL when that changed elsewhere (back, "clear all").
  useEffect(() => setSearch(view.query), [view.query]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const onSearch = (value: string) => {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => go({ query: value.trim() }), 300);
  };

  const setStatus = async (status: 'ready' | 'archived') => {
    setError(null);
    const result = await setFilesStatus(handle, selected, status);
    if (!result.ok) return setError(failureText(t, result));
    if (result.data.failed > 0) setError(t('files.status.someFailed', { count: result.data.failed }));
    clearSelection();
    refresh();
  };

  const applied = FILTERS.filter(({ field }) => view[field] !== '');
  const narrowed = view.query !== '' || applied.length > 0;
  const lastPage = Math.max(1, Math.ceil(files.total / files.pageSize));
  const bulkActions = [
    {
      content: view.status === 'archived' ? t('files.restore') : t('files.archive'),
      onAction: () => void setStatus(view.status === 'archived' ? 'ready' : 'archived'),
    },
    { content: t('files.deleteFiles'), destructive: true, onAction: () => setDeleting([...selected]) },
  ];
  const sortHeading = (title: string, ascending: LibraryView['sort'], descending: LibraryView['sort']) => ({
    title,
    sortable: true,
    sorted: view.sort === ascending ? ('asc' as const) : view.sort === descending ? ('desc' as const) : null,
    onSort: () => go({ sort: view.sort === descending ? ascending : descending }),
  });
  const when = useStoreTime();
  const nameButton = (id: string, name: string) => (
    <Button variant="tertiary" size="slim" textAlign="left" onClick={() => setOpen(id)}>
      {name}
    </Button>
  );

  const empty = narrowed
    ? { heading: t('files.empty.search.title'), description: t('files.empty.filtered.body') }
    : view.status === 'archived'
      ? { heading: t('files.empty.archived.title'), description: t('files.empty.archived.body') }
      : {
          heading: t('files.empty.title'),
          description: canManage ? t('files.empty.body') : t('files.empty.readOnly'),
        };

  return (
    <Page
      title={t('files.title')}
      subtitle={t('files.subtitle')}
      fullWidth
      primaryAction={
        canManage ? <UploadButton variant="primary" label={t('files.upload')} onFiles={queue.add} /> : undefined
      }
    >
      <DropArea disabled={!canManage} onFiles={queue.add}>
        <BlockStack gap="300">
          {limits.storeIsPrivate ? (
            <Banner tone="info" title={t('access.banner.title')}>
              <Text as="p">{t('access.files')}</Text>
            </Banner>
          ) : null}
          {error ? (
            <Banner tone="critical" onDismiss={() => setError(null)}>
              {error}
            </Banner>
          ) : null}
          <UploadList uploads={queue.uploads} onRetry={queue.retry} onClear={queue.clear} busy={queue.busy} />

          <Card padding="0">
            <IndexFilters
              tabs={TABS.map(({ id, key }) => ({ id, content: t(key) }))}
              selected={view.status === 'archived' ? 1 : 0}
              onSelect={(index) => go({ status: TABS[index]!.id })}
              queryValue={search}
              queryPlaceholder={t('files.search')}
              onQueryChange={onSearch}
              filterChoices={FILTERS.map(({ field, values }) => ({
                key: field,
                label: t(`files.filter.${field}`),
                options: (field === 'usedIn' ? usedInChoices : values).map((value) => ({
                  value,
                  label: t(`files.${field}.${value}`),
                })),
                onSelect: (value: string) => go({ [field]: value }),
              }))}
              appliedFilters={applied.map(({ field }) => ({
                key: field,
                label: t('kit.about', { name: t(`files.filter.${field}`), value: t(`files.${field}.${view[field]}`) }),
                onRemove: () => go({ [field]: '' }),
              }))}
              onClearAll={() => go({ query: '', kind: '', size: '', usedIn: '', alt: '' })}
              loading={pending}
            />
            <Box padding="200">
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <Text as="span" variant="bodySm" tone="subdued">
                  {t(`files.count.${pluralOf(files.total, locale)}`, { count: files.total })}
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Select
                    label={t('files.filter.sort')}
                    labelHidden
                    size="slim"
                    options={SORTS.map((value) => ({ value, label: t(`files.sort.${value}`) }))}
                    value={view.sort}
                    onChange={(value) => go({ sort: value as LibraryView['sort'] })}
                  />
                  {(['list', 'grid'] as const).map((layout) => (
                    <Button
                      key={layout}
                      size="slim"
                      pressed={view.layout === layout}
                      onClick={() => go({ layout, page: view.page })}
                    >
                      {t(`files.layout.${layout}`)}
                    </Button>
                  ))}
                </InlineStack>
              </InlineStack>
            </Box>

            {files.items.length === 0 ? (
              <BlockStack inlineAlign="center">
                <EmptyState heading={empty.heading} description={empty.description} />
                {canManage && !narrowed && view.status !== 'archived' ? (
                  <UploadButton variant="primary" label={t('files.upload')} onFiles={queue.add} />
                ) : null}
              </BlockStack>
            ) : view.layout === 'list' ? (
              <IndexTable
                resourceName={{ singular: t('files.one'), plural: t('files.many') }}
                itemCount={files.items.length}
                total={String(files.total)}
                selectable={canManage}
                selectedItemsCount={selected.length}
                allSelected={selected.length === files.items.length}
                onSelectionChange={selection.handleSelectionChange}
                promotedBulkActions={bulkActions}
                headings={[
                  sortHeading(t('files.name'), 'name', 'name-desc'),
                  { title: t('files.alt') },
                  sortHeading(t('files.column.date'), 'oldest', 'newest'),
                  sortHeading(t('files.column.size'), 'smallest', 'largest'),
                  { title: t('files.column.link') },
                ]}
              >
                {files.items.map((file, position) => (
                  <IndexTable.Row
                    key={file.id}
                    id={file.id}
                    position={position}
                    selected={selected.includes(file.id)}
                    accessibilityLabel={file.name}
                    onClick={() => setOpen(file.id)}
                  >
                    <IndexTable.Cell>
                      <InlineStack gap="300" blockAlign="center" wrap={false}>
                        <FileThumb file={file} size={40} />
                        <div style={{ minWidth: 0 }}>
                          {nameButton(file.id, file.name)}
                          <div style={{ paddingInlineStart: 16 }}>
                            <Text as="span" variant="bodySm" tone="subdued">
                              {formatOf(file.mimeType)}
                            </Text>
                          </div>
                        </div>
                      </InlineStack>
                    </IndexTable.Cell>
                    <IndexTable.Cell>{file.alt || '—'}</IndexTable.Cell>
                    <IndexTable.Cell>{when(file.createdAt)}</IndexTable.Cell>
                    <IndexTable.Cell>{sizeText(file.sizeBytes, locale)}</IndexTable.Cell>
                    <IndexTable.Cell>
                      <span onClick={(event) => event.stopPropagation()}>
                        <CopyLink url={file.url} name={file.name} />
                      </span>
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            ) : (
              <Box padding="300">
                {selected.length > 0 ? (
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" variant="headingSm">
                      {t('files.selected', { count: selected.length })}
                    </Text>
                    {bulkActions.map((action) => (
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
                ) : null}
                <div
                  style={{
                    display: 'grid',
                    gap: 16,
                    marginTop: 12,
                    gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                  }}
                >
                  {files.items.map((file) => (
                    <div
                      key={file.id}
                      style={{
                        padding: 8,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                        borderRadius: RADIUS['300'],
                        background: selected.includes(file.id) ? color('surfaceSelected') : 'transparent',
                      }}
                    >
                      <button
                        type="button"
                        aria-label={t('files.openNamed', { name: file.name })}
                        onClick={() => setOpen(file.id)}
                        style={{ display: 'block', width: '100%', padding: 0, border: 0, background: 'none', cursor: 'pointer' }}
                      >
                        <FileThumb file={file} size="fill" />
                      </button>
                      {canManage ? (
                        <Checkbox
                          label={file.name}
                          checked={selected.includes(file.id)}
                          onChange={(checked) => selection.handleSelectionChange('single', checked, file.id)}
                        />
                      ) : (
                        <Text as="p" variant="bodySm">
                          {file.name}
                        </Text>
                      )}
                      <Text as="p" variant="bodySm" tone="subdued">
                        {sizeText(file.sizeBytes, locale)}
                      </Text>
                    </div>
                  ))}
                </div>
              </Box>
            )}

            {lastPage > 1 ? (
              <Box padding="300">
                <Pagination
                  hasPrevious={files.page > 1}
                  hasNext={files.page < lastPage}
                  onPrevious={() => go({ page: files.page - 1 })}
                  onNext={() => go({ page: files.page + 1 })}
                  label={t('files.pageOf', { page: files.page, pages: lastPage })}
                />
              </Box>
            ) : null}
          </Card>

          <Text as="p" variant="bodySm" tone="subdued">
            {limits.quotaBytes
              ? t(`files.storage.of.${sizePlural(limits.usedBytes, locale)}`, {
                  used: sizeText(limits.usedBytes, locale),
                  quota: sizeText(limits.quotaBytes, locale),
                })
              : t(`files.storage.used.${sizePlural(limits.usedBytes, locale)}`, { used: sizeText(limits.usedBytes, locale) })}
            {` · ${t('files.upload.limit', {
              size: sizeText(limits.maxBytes, locale),
              video: sizeText(limits.maxVideoBytes, locale),
            })}`}
          </Text>
        </BlockStack>
      </DropArea>

      {open ? (
        <FileDetails
          key={open}
          handle={handle}
          id={open}
          locale={locale}
          canManage={canManage}
          limits={limits}
          onClose={() => setOpen(null)}
          onChanged={refresh}
          onDelete={(id) => {
            setOpen(null);
            setDeleting([id]);
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteFiles
          handle={handle}
          ids={deleting}
          onClose={() => {
            setDeleting(null);
            refresh();
          }}
          onDeleted={() => {
            setDeleting(null);
            clearSelection();
            refresh();
          }}
        />
      ) : null}
    </Page>
  );
}
