'use client';

/**
 * Web · components/FilePicker.tsx
 * Choose a file from the library, or upload one and choose that.
 *
 * Any screen under `/store/{handle}` may open it; the store comes from the
 * address. `onSelect` is called once per chosen file, in the order they were
 * chosen, and then `onClose`.
 *
 * With `multiple`, choices survive a change of page or search: the files
 * themselves are kept, not their ids, because the page they came from is gone.
 * Layer: web.
 */

import {
  Banner,
  BlockStack,
  Button,
  IndexFilters,
  InlineStack,
  Modal,
  Pagination,
  RADIUS,
  Spinner,
  Text,
  color,
  useTranslate,
} from '@deservefirst/ui';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

import { browseFiles } from '../app/actions/media-library';
import {
  ALTS,
  KINDS,
  SIZES,
  SORT_FIELDS,
  failureText,
  isAccepted,
  sortOf,
  sortParts,
  viewFrom,
  type FileLimitsDto,
  type FilePageDto,
  type LibraryView,
} from '../lib/media';
import type { FileDto } from '../lib/types';
import { FolderMark, FolderPath } from './FileFolders';
import { DropArea, FileThumb, UploadButton, UploadList } from './FileParts';
import { useUploads } from './use-uploads';

/** Until they are read, the server is the only judge. */
const UNKNOWN_LIMITS = { maxBytes: Number.POSITIVE_INFINITY, maxVideoBytes: Number.POSITIVE_INFINITY };

export interface PickedFile {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly alt: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly mimeType: string;
}

export interface FilePickerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSelect: (file: PickedFile) => void;
  /** Types to offer, as an input's `accept`: `image/*`, or a list. Omit for any. */
  readonly accept?: string;
  readonly multiple?: boolean;
}

const PAGE_SIZE = 24;
type Narrowed = Pick<LibraryView, 'kind' | 'size' | 'usedIn' | 'alt'>;
const EVERY: Narrowed = { kind: '', size: '', usedIn: '', alt: '' };

/** The library's own type filter, when `accept` is exactly one of them. */
function kindFor(accept: string | undefined): LibraryView['kind'] {
  if (!accept) return '';
  const kinds = new Set(accept.split(',').map((entry) => entry.trim().split('/')[0]));
  const [only] = kinds;
  return kinds.size === 1 && (only === 'image' || only === 'video') ? only : '';
}

const tile = (picked: boolean): CSSProperties => ({
  display: 'block',
  minWidth: 0,
  padding: 6,
  font: 'inherit',
  color: color('text'),
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  borderRadius: RADIUS['300'],
  border: `2px solid ${picked ? color('text') : 'transparent'}`,
  background: picked ? color('surfaceSelected') : 'transparent',
});

export function FilePicker(props: FilePickerProps) {
  // Mounted only while open, so it always opens on a fresh read and no choice
  // left over from last time.
  return props.open ? <OpenPicker {...props} /> : null;
}

function OpenPicker({ onClose, onSelect, accept, multiple = false }: FilePickerProps) {
  const t = useTranslate();
  const handle = String(useParams().handle ?? '');
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState<{ query: string; folder: string; page: number; sort: LibraryView['sort'] } & Narrowed>({
    ...EVERY,
    query: '',
    folder: '',
    page: 1,
    sort: 'newest',
  });
  /** What may be chosen here can settle the type, and then it is no question. */
  const fixedKind = kindFor(accept);
  const [loaded, setLoaded] = useState<{
    page: FilePageDto;
    limits: FileLimitsDto;
    canUpload: boolean;
    usedIn: readonly LibraryView['usedIn'][];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<readonly FileDto[]>([]);
  const turn = useRef(0);

  const load = useCallback(async () => {
    // Only the newest question may answer; a slow earlier one is out of date.
    const mine = ++turn.current;
    const result = await browseFiles(
      handle,
      { ...viewFrom({}), ...asked },
      PAGE_SIZE,
      fixedKind,
    );
    if (mine !== turn.current) return;
    setError(result.ok ? null : failureText(t, result));
    if (result.ok) setLoaded(result.data);
  }, [handle, fixedKind, asked, t]);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (query.trim() === asked.query) return;
    const timer = setTimeout(() => setAsked((current) => ({ ...current, query: query.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [query, asked.query]);

  const toggle = (file: FileDto) =>
    setChosen((current) => {
      if (current.some(({ id }) => id === file.id)) return current.filter(({ id }) => id !== file.id);
      return multiple ? [...current, file] : [file];
    });

  const queue = useUploads({
    handle,
    folder: asked.folder || undefined,
    limits: loaded?.limits ?? UNKNOWN_LIMITS,
    onUploaded: (file) => {
      if (isAccepted(file.mimeType, accept)) {
        setChosen((current) => (multiple ? [...current, file] : [file]));
      }
      void load();
    },
  });
  const upload = (files: readonly File[]) => queue.add(multiple ? files : files.slice(0, 1));

  const finish = () => {
    for (const { id, name, url, alt, width, height, mimeType } of chosen) {
      onSelect({ id, name, url, alt, width, height, mimeType });
    }
    onClose();
  };

  const filters = [
    ...(fixedKind ? [] : [{ field: 'kind', values: KINDS } as const]),
    { field: 'size', values: Object.keys(SIZES) },
    { field: 'usedIn', values: loaded?.usedIn ?? [] },
    { field: 'alt', values: ALTS },
  ] as const;
  const applied = filters.filter(({ field }) => asked[field] !== '');
  const narrow = (part: Partial<typeof asked>) => setAsked((current) => ({ ...current, page: 1, ...part }));
  const openFolder = (id: string | null) => {
    setQuery('');
    narrow({ folder: id ?? '', query: '' });
  };
  const folders = asked.page === 1 ? (loaded?.page.folders ?? []) : [];
  const files = loaded?.page.items.filter((file) => isAccepted(file.mimeType, accept)) ?? [];
  const pages = loaded ? Math.max(1, Math.ceil(loaded.page.total / loaded.page.pageSize)) : 1;

  return (
    <Modal
      open
      size="large"
      title={t(multiple ? 'files.picker.titleMany' : 'files.picker.title')}
      onClose={onClose}
      secondaryAction={{ content: t('files.cancel'), onAction: onClose }}
      primaryAction={{
        content: chosen.length > 1 ? t('files.picker.addMany', { count: chosen.length }) : t('files.picker.add'),
        onAction: finish,
        disabled: chosen.length === 0 || queue.busy,
      }}
    >
      <DropArea disabled={!loaded?.canUpload} onFiles={upload}>
        <BlockStack gap="300">
          {error ? (
            <Banner tone="critical" action={{ content: t('files.upload.retry'), onAction: () => void load() }}>
              {error}
            </Banner>
          ) : null}
          <InlineStack gap="200" blockAlign="center" align="space-between">
            {loaded?.canUpload ? (
              <UploadButton accept={accept} multiple={multiple} label={t('files.upload')} onFiles={upload} />
            ) : (
              <span />
            )}
          </InlineStack>
          <IndexFilters
            queryValue={query}
            queryPlaceholder={t('files.search')}
            onQueryChange={setQuery}
            filterChoices={filters.map(({ field, values }) => ({
              key: field,
              label: t(`files.filter.${field}`),
              options: values.map((value) => ({ value, label: t(`files.${field}.${value}`) })),
              onSelect: (value: string) => narrow({ [field]: value }),
            }))}
            appliedFilters={applied.map(({ field }) => ({
              key: field,
              choiceKey: field,
              value: asked[field],
              label: t('kit.about', { name: t(`files.filter.${field}`), value: t(`files.${field}.${asked[field]}`) }),
              onRemove: () => narrow({ [field]: '' }),
            }))}
            sort={{
              options: SORT_FIELDS.map(({ id }) => ({ id, label: t(`files.sort.by.${id}`) })),
              ...sortParts(asked.sort),
              onChange: (id, direction) => narrow({ sort: sortOf(id, direction) }),
            }}
            onClearAll={() => {
              setQuery('');
              narrow({ ...EVERY, query: '' });
            }}
          />
          <UploadList uploads={queue.uploads} onRetry={queue.retry} onClear={queue.clear} busy={queue.busy} />
          <FolderPath path={loaded?.page.path ?? []} onOpen={openFolder} />

          {loaded === null ? (
            error ? null : (
              <Spinner accessibilityLabel={t('files.loading')} />
            )
          ) : files.length + folders.length === 0 ? (
            <Text as="p" tone="subdued">
              {t(asked.query || applied.length > 0 ? 'files.picker.none' : 'files.picker.empty')}
            </Text>
          ) : (
            <div
              role="group"
              aria-label={t('files.title')}
              style={{
                display: 'grid',
                gap: 12,
                alignItems: 'start',
                maxHeight: '50vh',
                overflowY: 'auto',
                gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
              }}
            >
              {folders.map((folder) => (
                <button key={folder.id} type="button" onClick={() => openFolder(folder.id)} style={tile(false)}>
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      aspectRatio: '1',
                      borderRadius: RADIUS['200'],
                      background: color('surfaceSecondary'),
                    }}
                  >
                    <FolderMark size={56} />
                  </span>
                  <Text as="span" variant="bodySm">
                    {folder.name}
                  </Text>
                </button>
              ))}
              {files.map((file) => {
                const picked = chosen.some(({ id }) => id === file.id);
                return (
                  <button
                    key={file.id}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => toggle(file)}
                    style={tile(picked)}
                  >
                    <FileThumb file={{ ...file, alt: '' }} size="fill" />
                    <Text as="span" variant="bodySm">
                      {file.name}
                    </Text>
                  </button>
                );
              })}
            </div>
          )}

          <InlineStack align="space-between" blockAlign="center">
            <InlineStack gap="200" blockAlign="center">
              <span role="status">
                <Text as="span" variant="bodySm" tone="subdued">
                  {t('files.selected', { count: chosen.length })}
                </Text>
              </span>
              {multiple && chosen.length > 0 ? (
                <Button variant="tertiary" size="slim" onClick={() => setChosen([])}>
                  {t('files.picker.clear')}
                </Button>
              ) : null}
            </InlineStack>
            {pages > 1 ? (
              <Pagination
                hasPrevious={asked.page > 1}
                hasNext={asked.page < pages}
                onPrevious={() => setAsked({ ...asked, page: asked.page - 1 })}
                onNext={() => setAsked({ ...asked, page: asked.page + 1 })}
                label={t('files.pageOf', { page: asked.page, pages })}
              />
            ) : null}
          </InlineStack>
        </BlockStack>
      </DropArea>
    </Modal>
  );
}
