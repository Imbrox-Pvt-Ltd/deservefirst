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
  EmptySearchResult,
  IndexFilters,
  IndexTable,
  InlineStack,
  Page,
  Pagination,
  RADIUS,
  Text,
  Checkbox,
  color,
  columnIsVisible,
  toast,
  useIndexResourceState,
  useLastAsked,
  useTranslate,
  type ViewActions,
} from '@deservefirst/ui';
import { storePaths, type OwnListView } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

import { filesUsage, setFilesStatus } from '../app/actions/media-library';
import type { FolderDto } from '../lib/file-folders';
import {
  ALTS,
  KINDS,
  SIZES,
  SORT_FIELDS,
  USED_IN,
  failureText,
  searchOf,
  pluralOf,
  sizePlural,
  sizeText,
  sortOf,
  sortParts,
  viewFrom,
  type FileLimitsDto,
  type FilePageDto,
  type LibraryView,
} from '../lib/media';
import { DeleteFiles } from './DeleteFiles';
import { FileDetails } from './FileDetails';
import { DeleteFolder, FolderMark, FolderPath, FolderTree, MoveFiles, NameFolder } from './FileFolders';
import { DropArea, FileThumb, UploadButton, UploadList } from './FileParts';
import { useLibraryViews } from './use-library-views';
import { useUploads } from './use-uploads';
import { useStoreTime } from './StoreTime';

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
  /** Every folder of the store, for the column beside the sheet. */
  readonly allFolders?: readonly FolderDto[];
  readonly limits: FileLimitsDto;
  /** The places this store has, for the "used in" filter. */
  readonly usedInChoices: readonly LibraryView['usedIn'][];
  /** The views this person keeps of the library, and what can be done with them. */
  readonly ownViews: readonly OwnListView[];
  readonly viewActions: ViewActions;
  /** True when this seat may upload, describe, archive and delete. */
  readonly canManage: boolean;
}

/** A long name loses its middle, never the end that tells one picture from the next. */
function FileName({ name }: { readonly name: string }) {
  const dot = name.lastIndexOf('.');
  const kind = dot > 0 ? name.slice(dot) : '';
  const stem = kind ? name.slice(0, dot) : name;
  const end = Math.max(0, stem.length - 10);
  return (
    <span className="df-filename">
      <span className="df-filename__start">{stem.slice(0, end)}</span>
      <span className="df-filename__end">
        {stem.slice(end)}
        <small>{kind}</small>
      </span>
    </span>
  );
}

/** In how many places each file is used. Asked once the list is there, which does not wait for it. */
function useReferences(handle: string, items: FilePageDto['items']) {
  const t = useTranslate();
  const [found, setFound] = useState<ReadonlyMap<string, number>>(new Map());
  const ids = items.map(({ id }) => id).join();
  useEffect(() => {
    if (!ids) return;
    let here = true;
    filesUsage(handle, ids.split(',')).then(
      (answer) => here && answer.ok && setFound(new Map(answer.data.map(({ id, usedIn }) => [id, usedIn.length]))),
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [handle, ids]);
  return (id: string, locale: string): string => {
    const count = found.get(id) ?? 0;
    return count === 0 ? '' : t(`files.references.${pluralOf(count, locale)}`, { count });
  };
}

export function FilesLibrary({
  handle,
  locale,
  view,
  files,
  allFolders = [],
  limits,
  usedInChoices,
  ownViews,
  viewActions,
  canManage,
}: FilesLibraryProps) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<readonly string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The window about folders that is open. */
  const [asking, setAsking] = useState<
    { readonly what: 'new' | 'move' } | { readonly what: 'rename' | 'delete'; readonly folder: FolderDto } | null
  >(null);
  // They come with every page, and stand before the files of the first.
  const folders = files.page === 1 ? files.folders : [];
  const selection = useIndexResourceState([...folders, ...files.items]);
  const { selectedResources: selected, clearSelection } = selection;

  const refresh = () => startTransition(() => router.refresh());
  const queue = useUploads({ handle, limits, folder: view.folder || undefined, onUploaded: refresh });

  const address = useLastAsked(searchOf(view));
  const go = (part: Partial<LibraryView>) => {
    // Any narrowing starts again at the first page: page 4 of another list is nowhere.
    const query = searchOf({ ...viewFrom(Object.fromEntries(address.now())), page: 1, ...part });
    address.sent(query);
    clearSelection();
    startTransition(() => router.push(`${storePaths.files(handle)}${query ? `?${query}` : ''}`));
  };

  const setStatus = async (status: 'ready' | 'archived') => {
    setError(null);
    const result = await setFilesStatus(handle, selected, status);
    if (!result.ok) return setError(failureText(t, result));
    if (result.data.failed > 0) setError(t('files.status.someFailed', { count: result.data.failed }));
    clearSelection();
    refresh();
  };

  const views = useLibraryViews(view, ownViews, viewActions, go);
  const applied = FILTERS.filter(({ field }) => view[field] !== '');
  const narrowed = view.query !== '' || applied.length > 0;
  const lastPage = Math.max(1, Math.ceil(files.total / files.pageSize));
  const chosenFolders = folders.filter(({ id }) => selected.includes(id)).map(({ id }) => id);
  const chosenFiles = selected.filter((id) => !chosenFolders.includes(id));
  const move = { content: t('files.folder.moveTo'), onAction: () => setAsking({ what: 'move' }) };
  const openFolder = (id: string | null) => go({ folder: id ?? '', query: '' });
  // A folder has no archive, and is deleted by itself, because the question names what is in it.
  const bulkActions: readonly { content: string; destructive?: boolean; onAction: () => void }[] = chosenFolders.length > 0 ? [move] : [
    move,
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
  const headings = [
    { id: 'name', ...sortHeading(t('files.name'), 'name', 'name-desc'), grows: true },
    { id: 'alt', title: t('files.alt') },
    { id: 'date', ...sortHeading(t('files.column.date'), 'oldest', 'newest') },
    { id: 'size', ...sortHeading(t('files.column.size'), 'smallest', 'largest'), alignment: 'end' as const },
    { id: 'references', title: t('files.column.references'), fixed: true },
  ].map((heading, at) => ({ ...heading, fixed: at === 0 || heading.id === 'references', hidden: at > 0 && heading.id !== 'references' && !columnIsVisible(heading.id, view.columns) }));
  const places = useReferences(handle, files.items);
  const when = useStoreTime();
  const nameButton = (id: string, name: string) => (
    <button
      type="button"
      className="df-rowlink"
      title={name}
      aria-label={name}
      onClick={(event) => {
        event.stopPropagation();
        setOpen(id);
      }}
    >
      <FileName name={name} />
    </button>
  );

  const settled = (words: string) => {
    toast(t(words));
    setAsking(null);
    clearSelection();
    refresh();
  };
  const inside = (folder: FolderDto) => t(`files.count.${pluralOf(folder.files, locale)}`, { count: folder.files });
  const folderActions = (folder: FolderDto) =>
    canManage ? (
      <InlineStack gap="100">
        <Button
          variant="tertiary"
          size="slim"
          accessibilityLabel={t('files.folder.renameNamed', { name: folder.name })}
          onClick={() => setAsking({ what: 'rename', folder })}
        >
          {t('files.folder.renameShort')}
        </Button>
        <Button
          variant="tertiary"
          size="slim"
          accessibilityLabel={t('files.folder.deleteNamed', { name: folder.name })}
          onClick={() => setAsking({ what: 'delete', folder })}
        >
          {t('files.delete')}
        </Button>
      </InlineStack>
    ) : null;

  const empty = narrowed
    ? { heading: t('files.empty.search.title'), description: t('files.empty.filtered.body') }
    : view.status === 'archived'
      ? { heading: t('files.empty.archived.title'), description: t('files.empty.archived.body') }
      : {
          heading: t(view.folder ? 'files.folder.empty' : 'files.empty.title'),
          description: canManage ? t('files.empty.body') : t('files.empty.readOnly'),
        };

  return (
    <Page
      title={t('files.title')}
      fullWidth
      secondaryActions={
        canManage && view.status !== 'archived'
          ? [{ content: t('files.folder.new'), onAction: () => setAsking({ what: 'new' }) }]
          : []
      }
      moreActions={[
        view.layout === 'list'
          ? { content: t('files.show.grid'), onAction: () => go({ layout: 'grid', page: view.page }) }
          : { content: t('files.show.list'), onAction: () => go({ layout: 'list', page: view.page }) },
      ]}
      primaryAction={
        canManage ? <UploadButton variant="primary" label={t('files.upload')} onFiles={queue.add} /> : undefined
      }
    >
      <FolderTree
        folders={allFolders}
        open={view.folder}
        path={files.path}
        address={(id) => `${storePaths.files(handle)}${id ? `?folder=${id}` : ''}`}
        onOpen={openFolder}
        onNew={canManage && view.status !== 'archived' ? () => setAsking({ what: 'new' }) : undefined}
      />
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

          <FolderPath path={files.path} onOpen={openFolder} />

          <Card padding="0">
            <IndexFilters
              {...views.bar}
              queryValue={view.query}
              queryPlaceholder={t('files.search')}
              onQueryChange={(value) => go({ query: value.trim() })}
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
                choiceKey: field,
                value: view[field],
                label: t('kit.about', { name: t(`files.filter.${field}`), value: t(`files.${field}.${view[field]}`) }),
                onRemove: () => go({ [field]: '' }),
              }))}
              sort={{
                options: SORT_FIELDS.map(({ id }) => ({ id, label: t(`files.sort.by.${id}`) })),
                ...sortParts(view.sort),
                inHeads: view.layout === 'list',
                onChange: (id, direction) => go({ sort: sortOf(id, direction) }),
              }}
              columns={
                view.layout === 'list'
                  ? {
                      columns: headings.map(({ id, title, fixed }) => ({ id, title, fixed })),
                      selected: view.columns,
                      onChange: (columns) => go({ columns, page: view.page }),
                    }
                  : undefined
              }
              onClearAll={() => go({ query: '', kind: '', size: '', usedIn: '', alt: '' })}
              loading={pending}
            />


            {files.items.length + folders.length === 0 ? (
              <div className="df-list__empty">
                <EmptySearchResult art={narrowed ? 'search' : 'empty'} title={empty.heading} description={empty.description}>
                  {canManage && !narrowed && view.status !== 'archived' ? (
                    <UploadButton variant="primary" label={t('files.upload')} onFiles={queue.add} />
                  ) : null}
                </EmptySearchResult>
              </div>
            ) : view.layout === 'list' ? (
              <IndexTable
                resourceName={{ singular: t('files.one'), plural: t('files.many') }}
                itemCount={folders.length + files.items.length}
                // Folders are not counted as files, here as in the line above the list.
                total={String(files.total)}
                selectable={canManage}
                selectedItemsCount={selected.length}
                allSelected={selected.length === folders.length + files.items.length}
                onSelectionChange={selection.handleSelectionChange}
                promotedBulkActions={bulkActions}
                headings={headings}
              >
                {folders.map((folder, position) => (
                  <IndexTable.Row
                    key={folder.id}
                    id={folder.id}
                    position={position}
                    selected={selected.includes(folder.id)}
                    accessibilityLabel={folder.name}
                    onClick={() => openFolder(folder.id)}
                  >
                    <IndexTable.Cell asHeader>
                      <InlineStack gap="300" blockAlign="center" wrap={false}>
                        <FolderMark size={36} />
                        <div className="df-table__two">
                          <button type="button" className="df-rowlink" title={folder.name}>
                            {folder.name}
                          </button>
                          <div>
                            <Text as="span" variant="bodySm" tone="subdued">
                              {inside(folder)}
                            </Text>
                          </div>
                        </div>
                      </InlineStack>
                    </IndexTable.Cell>
                    <IndexTable.Cell>{''}</IndexTable.Cell>
                    <IndexTable.Cell>{when(folder.createdAt)}</IndexTable.Cell>
                    <IndexTable.Cell alignment="end">{''}</IndexTable.Cell>
                    <IndexTable.Cell named={false}>
                      <span onClick={(event) => event.stopPropagation()}>{folderActions(folder)}</span>
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
                {files.items.map((file, position) => (
                  <IndexTable.Row
                    key={file.id}
                    id={file.id}
                    position={folders.length + position}
                    selected={selected.includes(file.id)}
                    accessibilityLabel={file.name}
                    onClick={() => setOpen(file.id)}
                  >
                    <IndexTable.Cell asHeader>
                      <InlineStack gap="300" blockAlign="center" wrap={false}>
                        <FileThumb file={file} size={36} />
                        {nameButton(file.id, file.name)}
                      </InlineStack>
                    </IndexTable.Cell>
                    <IndexTable.Cell>{file.alt}</IndexTable.Cell>
                    <IndexTable.Cell>{when(file.createdAt)}</IndexTable.Cell>
                    <IndexTable.Cell alignment="end">{sizeText(file.sizeBytes, locale)}</IndexTable.Cell>
                    <IndexTable.Cell>{places(file.id, locale)}</IndexTable.Cell>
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
                  {folders.map((folder) => (
                    <div
                      key={folder.id}
                      style={{
                        padding: 8,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                        borderRadius: RADIUS['300'],
                        background: selected.includes(folder.id) ? color('surfaceSelected') : 'transparent',
                      }}
                    >
                      <button
                        type="button"
                        aria-label={t('files.openNamed', { name: folder.name })}
                        onClick={() => openFolder(folder.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '100%',
                          aspectRatio: '1',
                          padding: 0,
                          border: 0,
                          borderRadius: RADIUS['200'],
                          background: color('surfaceSecondary'),
                          cursor: 'pointer',
                        }}
                      >
                        <FolderMark size={72} />
                      </button>
                      {canManage ? (
                        <Checkbox
                          label={folder.name}
                          checked={selected.includes(folder.id)}
                          onChange={(checked) => selection.handleSelectionChange('single', checked, folder.id)}
                        />
                      ) : (
                        <Text as="p" variant="bodySm">
                          {folder.name}
                        </Text>
                      )}
                      <Text as="p" variant="bodySm" tone="subdued">
                        {inside(folder)}
                      </Text>
                      {folderActions(folder)}
                    </div>
                  ))}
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
            {`${t(`files.count.${pluralOf(files.total, locale)}`, { count: files.total })} · `}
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

      {views.dialog}
      {asking?.what === 'new' || asking?.what === 'rename' ? (
        <NameFolder
          handle={handle}
          folder={asking.what === 'rename' ? asking.folder : undefined}
          parentId={view.folder || null}
          onClose={() => setAsking(null)}
          onDone={() => settled(`files.folder.${asking.what === 'rename' ? 'renamed' : 'created'}`)}
        />
      ) : null}
      {asking?.what === 'move' ? (
        <MoveFiles
          handle={handle}
          fileIds={chosenFiles}
          folderIds={chosenFolders}
          // A search shows files of several folders, so any of them may be the destination.
          from={narrowed ? undefined : view.folder || null}
          onClose={() => setAsking(null)}
          onDone={() => settled('files.moved')}
        />
      ) : null}
      {asking?.what === 'delete' ? (
        <DeleteFolder handle={handle} folder={asking.folder} onClose={() => setAsking(null)} onDone={() => settled('files.folder.deleted')} />
      ) : null}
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
            toast(t(deleting.length === 1 ? 'files.deleted.one' : 'files.deleted.many'));
            setDeleting(null);
            clearSelection();
            refresh();
          }}
        />
      ) : null}
    </Page>
  );
}
