'use client';

/**
 * Web · components/FilesLibrary.tsx
 * The media library.
 *
 * A grid rather than a table, because the answer to "which image was it" is the
 * image. A list of filenames is what a media library looks like when nobody
 * asked what it is for — `banner-final-2.png` and `banner-final-3.png` are
 * indistinguishable as text and obvious as pictures.
 *
 * Upload is a real upload: the browser reads the bytes, the server action posts
 * them, and the file appears because it is in the database — not because this
 * component pushed an optimistic tile into an array. There is no fake progress
 * bar; the button says what it is doing and the tile arrives when the server
 * says so (R5).
 *
 * The tab lives in `status` in the URL, like every other list on the platform,
 * so an archived view is a destination somebody can link to and return to.
 * Layer: web.
 */

import {
  Badge,
  BlockStack,
  Banner,
  Box,
  Button,
  Card,
  EmptyState,
  IndexFilters,
  InlineStack,
  Page,
  Select,
  Spinner,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, useTransition } from 'react';

import { deleteFile, setFileAlt, setFileStatus, uploadFile } from '../app/actions/files';
import type { FileDto } from '../lib/types';

export interface FilesLibraryProps {
  readonly handle: string;
  readonly files: readonly FileDto[];
  readonly status: 'ready' | 'archived';
  /** The current search, from the URL — so a filtered library is linkable. */
  readonly query: string;
  /** Which kinds are shown, and in what order. Both live in the URL. */
  readonly kind: 'all' | 'image' | 'document';
  readonly sort: 'newest' | 'oldest' | 'name' | 'largest';
  /** True when this seat may upload, describe, archive and delete. */
  readonly canManage: boolean;
}

/**
 * Ids and KEYS, not labels.
 *
 * These sit outside the component, where no translator exists — so holding
 * finished English here is what would keep the screen English no matter how
 * many `t()` calls the markup grew.
 */
const TABS = [
  { id: 'ready', key: 'files.tab.all' },
  { id: 'archived', key: 'files.tab.archived' },
] as const;

/** Bytes as a person reads them. */
function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The bit after the last dot, for the tile that has no picture to show. */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? 'FILE' : name.slice(dot + 1).toUpperCase().slice(0, 4);
}

const isImage = (mimeType: string) => mimeType.startsWith('image/');

/** Reads a browser File into the base64 the API accepts. */
function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`${file.name} could not be read.`));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      // `readAsDataURL` gives "data:<mime>;base64,<payload>" — the API wants
      // the payload, and the mime is taken from the File itself rather than
      // parsed back out of a string.
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  });
}

const KINDS = [
  { key: 'files.kind.all', value: 'all' },
  { key: 'files.kind.image', value: 'image' },
  { key: 'files.kind.document', value: 'document' },
] as const;

const SORTS = [
  { key: 'files.sort.newest', value: 'newest' },
  { key: 'files.sort.oldest', value: 'oldest' },
  { key: 'files.sort.name', value: 'name' },
  { key: 'files.sort.largest', value: 'largest' },
] as const;

export function FilesLibrary({
  handle,
  files,
  status,
  query,
  kind,
  sort,
  canManage,
}: FilesLibraryProps) {
  const t = useTranslate();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FileDto | null>(null);
  const [search, setSearch] = useState(query);
  const [alt, setAlt] = useState('');

  const refresh = useCallback(() => startTransition(() => router.refresh()), [router]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * One navigation for every narrowing on the screen.
   *
   * Each control changes one part and carries the rest, because a filter that
   * silently clears the search is a filter people stop trusting — and the URL
   * has to describe the whole view for a link to it to mean anything.
   */
  const go = useCallback(
    (next: {
      status?: 'ready' | 'archived';
      term?: string;
      kind?: 'all' | 'image' | 'document';
      sort?: 'newest' | 'oldest' | 'name' | 'largest';
    }) => {
      const params = new URLSearchParams({ status: next.status ?? status });
      const term = next.term ?? search;
      const nextKind = next.kind ?? kind;
      const nextSort = next.sort ?? sort;

      if (term.trim() !== '') params.set('query', term.trim());
      if (nextKind !== 'all') params.set('kind', nextKind);
      // Omitted when it is the default, so an untouched library has a clean URL.
      if (nextSort !== 'newest') params.set('sort', nextSort);

      router.push(`/store/${handle}/content/files?${params.toString()}`);
    },
    [handle, router, status, search, kind, sort],
  );

  const open = (file: FileDto) => {
    setSelected(file);
    setAlt(file.alt);
    setError(null);
  };

  const onPicked = async (picked: FileList | null) => {
    if (!picked || picked.length === 0) return;
    setError(null);

    // Sequential rather than parallel: ten images at once is ten multi-megabyte
    // bodies in flight, and the first failure in a parallel batch is the one
    // nobody sees.
    for (const file of Array.from(picked)) {
      setBusy(t('state.upload.busy', { name: file.name }));
      try {
        const result = await uploadFile(handle, {
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          contentBase64: await readAsBase64(file),
        });
        if (!result.ok) {
          setError(result.error ?? t('state.upload.failed', { name: file.name }));
          break;
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('state.upload.failed', { name: file.name }));
        break;
      }
    }

    setBusy(null);
    if (input.current) input.current.value = '';
    refresh();
  };

  const act = async (run: () => Promise<{ ok: boolean; error?: string }>, label: string) => {
    setBusy(label);
    const result = await run();
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? t('files.failed'));
      return;
    }
    setError(null);
    setSelected(null);
    refresh();
  };

  return (
    <Page
      title={t('files.title')}
      subtitle={t('files.subtitle')}
      // The grid wants the pane. A media library centred in a 1000px column
      // shows two rows of thumbnails where the screen had room for four, and
      // scanning for the right picture is the entire task.
      fullWidth
      primaryAction={
        canManage
          ? {
              content: busy ? t('files.uploading') : t('files.upload'),
              onAction: () => input.current?.click(),
              disabled: busy !== null,
            }
          : undefined
      }
    >
      <BlockStack gap="400">
        {/* Outside the button so the button stays a button; `multiple` because
            a media library is somewhere you empty a folder into. */}
        <input
          ref={input}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={(event) => void onPicked(event.target.files)}
        />

        {error ? (
          <Banner tone="critical" title={t('files.upload.failed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <IndexFilters
          tabs={TABS.map((tab) => ({ id: tab.id, content: t(tab.key) }))}
          selected={Math.max(0, TABS.findIndex((tab) => tab.id === status))}
          onSelect={(index: number) => go({ status: TABS[index]!.id })}
          queryValue={search}
          queryPlaceholder={t('files.search')}
          /**
           * The search lives in the URL like every other list state, so a
           * filtered library can be linked to and survives a reload. Typing
           * updates the box immediately and the address after a beat, because
           * navigating on every keystroke makes the field feel like it is
           * fighting you.
           */
          onQueryChange={(value: string) => {
            setSearch(value);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => go({ term: value }), 350);
          }}
        />

        {/**
          * The narrowings, and what they left.
          *
          * The count is not decoration: a library filtered to nothing looks
          * identical to a library that is empty, and the difference decides
          * whether a merchant clears a filter or uploads the file again.
          */}
        <InlineStack gap="300" blockAlign="center" align="space-between">
          <InlineStack gap="200" blockAlign="center">
            <Select
              label={t('files.filter.type')}
              labelHidden
              size="slim"
              options={KINDS.map((entry) => ({ label: t(entry.key), value: entry.value }))}
              value={kind}
              onChange={(value: string) => go({ kind: value as 'all' | 'image' | 'document' })}
            />
            <Select
              label={t('files.filter.sort')}
              labelHidden
              size="slim"
              options={SORTS.map((entry) => ({ label: t(entry.key), value: entry.value }))}
              value={sort}
              onChange={(value: string) => go({ sort: value as typeof sort })}
            />
          </InlineStack>

          <Text as="p" tone="subdued" variant="bodySm">
            {t(files.length === 1 ? 'files.count.one' : 'files.count.many', {
              count: files.length,
            })}
          </Text>
        </InlineStack>

        {busy ? (
          <InlineStack gap="200" blockAlign="center">
            <Spinner size="small" />
            <Text as="p" tone="subdued">
              {busy}
            </Text>
          </InlineStack>
        ) : null}

        {/**
          * Grid and panel side by side, because the panel is ABOUT the tile you
          * clicked. Below the grid it was a scroll away from its own subject —
          * you opened a file and the thing you opened went off screen.
          */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
        {files.length === 0 ? (
          <Card padding="0">
            <EmptyState
              art="layout"
              heading={
                query.trim() !== ''
                  ? t('files.empty.search.title')
                  : status === 'archived'
                    ? t('files.empty.archived.title')
                    : t('files.empty.title')
              }
              description={
                query.trim() !== ''
                  ? t('files.empty.search.body', { query })
                  : status === 'archived'
                    ? t('files.empty.archived.body')
                    : t('files.empty.body')
              }
              detail={
                canManage || status === 'archived' ? undefined : t('files.empty.readOnly')
              }
            />
          </Card>
        ) : (
          <div
            style={{
              display: 'grid',
              // Dense on purpose: a media library's job is to show as many
              // recognisable thumbnails as the screen can hold.
              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
              gap: 12,
            }}
          >
            {files.map((file) => (
              <button
                key={file.id}
                type="button"
                // A stable hook for the acceptance walk. Counting tiles by
                // matching their label text got the count wrong the first time
                // — "29 B" and "4 KB" do not share a pattern — and a test that
                // miscounts reports a working upload as broken.
                data-file-id={file.id}
                onClick={() => open(file)}
                /**
                 * The open file is marked on the grid.
                 *
                 * The panel describes ONE tile and nothing said which — on a
                 * screen of near-identical thumbnails that is the difference
                 * between editing the alt text of the file you meant and the
                 * one beside it.
                 */
                aria-pressed={selected?.id === file.id}
                style={{
                  display: 'block',
                  padding: 0,
                  border:
                    selected?.id === file.id
                      ? '2px solid var(--df-focus, #005bd3)'
                      : '1px solid var(--df-border)',
                  borderRadius: 8,
                  background: 'var(--df-surface)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  overflow: 'hidden',
                }}
                aria-label={`${file.name}, ${humanSize(file.sizeBytes)}`}
              >
                <div
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    aspectRatio: '4 / 3',
                    background: 'var(--df-surface-secondary)',
                    overflow: 'hidden',
                  }}
                >
                  {isImage(file.mimeType) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={file.url}
                      alt={file.alt || file.name}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <Text as="span" variant="headingMd" tone="subdued">
                      {extensionOf(file.name)}
                    </Text>
                  )}
                </div>

                <Box padding="200">
                  <BlockStack gap="50">
                    <Text as="p" variant="bodySm" truncate>
                      {file.name}
                    </Text>
                    <Text as="p" variant="bodyXs" tone="subdued">
                      {humanSize(file.sizeBytes)}
                      {file.width && file.height ? ` · ${file.width}×${file.height}` : ''}
                    </Text>
                  </BlockStack>
                </Box>
              </button>
            ))}
          </div>
        )}

        </div>

        {selected ? (
          <div
            style={{
              // Sticks while the grid scrolls, so the file stays with its
              // details on a library with a hundred images in it.
              position: 'sticky',
              top: 0,
              flex: '0 0 360px',
              width: 360,
            }}
          >
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between" blockAlign="start" gap="400">
                <BlockStack gap="100">
                  <Text as="h2" variant="headingMd" breakWord>
                    {selected.name}
                  </Text>
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" tone="subdued" variant="bodySm">
                      {selected.mimeType} · {humanSize(selected.sizeBytes)}
                      {selected.width && selected.height
                        ? ` · ${selected.width}×${selected.height}`
                        : ''}
                    </Text>
                    {selected.status === 'archived' ? (
                      <Badge>{t('files.tab.archived')}</Badge>
                    ) : null}
                  </InlineStack>
                </BlockStack>
                <Button onClick={() => setSelected(null)}>{t('files.close')}</Button>
              </InlineStack>

              {/**
               * The address, read-only and selectable. This is the single most
               * useful thing on the screen — it is why a merchant opened the
               * library — and it comes from the API rather than being assembled
               * here, so it stays right when the bytes move behind a CDN.
               */}
              <TextField
                label={t('files.address')}
                value={selected.url}
                readOnly
                helpText={t('files.address.help')}
                onChange={() => {}}
              />

              {canManage ? (
                <>
                  <TextField
                    label={t('files.alt')}
                    value={alt}
                    helpText={t('files.alt.help')}
                    onChange={(value: string) => setAlt(value)}
                  />

                  <InlineStack gap="200">
                    <Button
                      variant="primary"
                      disabled={busy !== null || alt === selected.alt}
                      onClick={() =>
                        void act(() => setFileAlt(handle, selected.id, alt), t('files.busy.saving'))
                      }
                    >
                      {t('files.alt.save')}
                    </Button>

                    <Button
                      disabled={busy !== null}
                      onClick={() =>
                        void act(
                          () =>
                            setFileStatus(
                              handle,
                              selected.id,
                              selected.status === 'archived' ? 'ready' : 'archived',
                            ),
                          selected.status === 'archived'
                            ? t('files.busy.restoring')
                            : t('files.busy.archiving'),
                        )
                      }
                    >
                      {t(selected.status === 'archived' ? 'files.restore' : 'files.archive')}
                    </Button>

                    <Button
                      tone="critical"
                      disabled={busy !== null}
                      onClick={() =>
                        void act(() => deleteFile(handle, selected.id), t('files.busy.deleting'))
                      }
                    >
                      {t('files.delete')}
                    </Button>
                  </InlineStack>

                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('files.archive.note')}
                  </Text>
                </>
              ) : null}
            </BlockStack>
          </Card>
          </div>
        ) : null}
        </div>
      </BlockStack>
    </Page>
  );
}
