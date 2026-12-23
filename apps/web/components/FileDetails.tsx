'use client';

/**
 * Web · components/FileDetails.tsx
 * One file, large: its picture, name, alt text, focal point, address and the
 * places it is used.
 *
 * Renaming changes the address, so a rename of a file in use is held at a
 * warning that lists those places until it is confirmed. Replacing keeps the
 * address, so it needs no such question.
 * Layer: web.
 */

import {
  Banner,
  BlockStack,
  Button,
  InlineStack,
  Modal,
  Spinner,
  Text,
  TextField,
  color,
  useTranslate,
} from '@deservefirst/ui';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fileDetail, saveFileDetails, setFilesStatus } from '../app/actions/media-library';
import { answered, failureText, isPicture, isRaster, sizeText, type FileDetailDto, type MediaFailure } from '../lib/media';
import { uploadFileBytes } from '../lib/upload-file';
import { CopyLink } from './CopyLink';
import { UploadButton, UsageList } from './FileParts';
import { useUnsavedChanges } from './platform/UnsavedGuard';

type Point = { readonly x: number; readonly y: number };

export function FileDetails({
  handle,
  id,
  locale,
  canManage,
  canSetFocalPoint,
  onClose,
  onChanged,
  onDelete,
}: {
  readonly handle: string;
  readonly id: string;
  readonly locale: string;
  readonly canManage: boolean;
  /** False when the server cannot crop, so a focal point would do nothing. */
  readonly canSetFocalPoint: boolean;
  readonly onClose: () => void;
  readonly onChanged: () => void;
  readonly onDelete: (id: string) => void;
}) {
  const t = useTranslate();
  const [file, setFile] = useState<FileDetailDto | null>(null);
  const [name, setName] = useState('');
  const [alt, setAlt] = useState('');
  const [focal, setFocal] = useState<Point | null>(null);
  const [busy, setBusy] = useState<'saving' | 'replacing' | 'status' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<'rename' | 'discard' | null>(null);

  const turn = useRef(0);
  const load = useCallback(async () => {
    // Only the newest read may fill the form; a late one would erase typing.
    const mine = ++turn.current;
    const result = await fileDetail(handle, id);
    if (mine !== turn.current) return;
    if (!result.ok) return setError(failureText(t, result));
    setFile(result.data);
    setName(result.data.name);
    setAlt(result.data.alt);
    setFocal(result.data.focalPoint);
  }, [handle, id, t]);

  useEffect(() => void load(), [load]);

  const renamed = file !== null && name.trim() !== file.name;
  const focalChanged = file !== null && (focal?.x !== file.focalPoint?.x || focal?.y !== file.focalPoint?.y);
  const dirty = file !== null && (renamed || alt !== file.alt || focalChanged);

  useUnsavedChanges(dirty);

  const fail = (failure: MediaFailure) => setError(failureText(t, failure));

  const save = async () => {
    if (!file) return;
    if (renamed && file.usedIn.length > 0 && asking !== 'rename') return setAsking('rename');
    setAsking(null);
    setBusy('saving');
    setError(null);
    const result = await answered(saveFileDetails(handle, file.id, {
      version: file.version,
      ...(renamed ? { name: name.trim() } : {}),
      ...(alt !== file.alt ? { alt } : {}),
      ...(focalChanged ? { focalPoint: focal } : {}),
    }));
    setBusy(null);
    if (!result.ok) return fail(result);
    setNotice(t('files.saved'));
    onChanged();
    await load();
  };

  const replace = async (chosen: File | undefined) => {
    if (!file || !chosen) return;
    setBusy('replacing');
    setError(null);
    const result = await answered(uploadFileBytes({
      handle,
      file: chosen,
      replaces: { id: file.id, version: file.version },
    }));
    setBusy(null);
    if (!result.ok) return fail(result);
    setNotice(t('files.replaced'));
    onChanged();
    await load();
  };

  const toggleArchived = async () => {
    if (!file) return;
    setBusy('status');
    const result = await answered(setFilesStatus(handle, [file.id], file.status === 'archived' ? 'ready' : 'archived'));
    setBusy(null);
    if (!result.ok) return fail(result);
    onChanged();
    onClose();
  };

  const picking = canManage && canSetFocalPoint && file !== null && isRaster(file.mimeType);

  return (
    <Modal
      open
      size="large"
      title={file?.name ?? t('files.details')}
      onClose={() => (dirty && asking !== 'discard' ? setAsking('discard') : onClose())}
      secondaryAction={{
        content: asking === 'discard' ? t('files.discard') : t('files.close'),
        onAction: () => (dirty && asking !== 'discard' ? setAsking('discard') : onClose()),
      }}
      primaryAction={
        canManage
          ? {
              content: asking === 'rename' ? t('files.rename.confirm') : t('files.save'),
              onAction: () => void save(),
              loading: busy === 'saving',
              disabled: !dirty || busy !== null || name.trim() === '',
            }
          : undefined
      }
    >
      <BlockStack gap="300">
        {error ? <Banner tone="critical">{error}</Banner> : null}
        {notice && !dirty && !error ? <Banner tone="success">{notice}</Banner> : null}
        {asking === 'discard' && dirty ? <Banner tone="warning">{t('files.discard.body')}</Banner> : null}
        {asking === 'rename' && file ? (
          <Banner tone="warning" title={t('files.rename.title')}>
            {t('files.rename.body')}
            <UsageList handle={handle} usedIn={file.usedIn} />
          </Banner>
        ) : null}

        {file === null ? (
          error ? null : (
            <Spinner accessibilityLabel={t('files.loading')} />
          )
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <BlockStack gap="200">
                <Preview file={file} focal={picking ? focal : null} onPick={picking ? setFocal : undefined} />
                {picking ? (
                  <InlineStack align="space-between" blockAlign="center">
                    <Text as="span" variant="bodySm" tone="subdued">
                      {t('files.focal.help')}
                    </Text>
                    {focal ? (
                      <Button variant="tertiary" size="slim" onClick={() => setFocal(null)}>
                        {t('files.focal.remove')}
                      </Button>
                    ) : null}
                  </InlineStack>
                ) : null}
                <Text as="p" variant="bodySm" tone="subdued">
                  {[
                    file.mimeType,
                    file.width && file.height ? `${file.width} × ${file.height}` : null,
                    sizeText(file.sizeBytes, locale),
                    new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(file.createdAt)),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <InlineStack gap="200">
                  <CopyLink url={file.url} name={file.name} />
                  <Button url={file.url} external size="slim">
                    {t('files.open')}
                  </Button>
                  {canManage ? (
                    <UploadButton
                      multiple={false}
                      accept={file.mimeType}
                      disabled={busy !== null || dirty}
                      label={busy === 'replacing' ? t('files.replacing') : t('files.replace')}
                      onFiles={(files) => void replace(files[0])}
                    />
                  ) : null}
                </InlineStack>
                {canManage ? (
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t('files.replace.help')}
                  </Text>
                ) : null}
              </BlockStack>
            </div>

            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <BlockStack gap="300">
                <TextField
                  label={t('files.name')}
                  value={name}
                  onChange={(value) => {
                    setName(value);
                    setAsking(null);
                  }}
                  maxLength={255}
                  readOnly={!canManage}
                  helpText={t('files.name.help')}
                />
                {isPicture(file.mimeType) ? (
                  <TextField
                    label={t('files.alt')}
                    value={alt}
                    onChange={setAlt}
                    multiline={3}
                    maxLength={512}
                    readOnly={!canManage}
                    helpText={t('files.alt.help')}
                  />
                ) : null}
                <div>
                  <Text as="h3" variant="headingSm">
                    {t('files.used.title')}
                  </Text>
                  {file.usedIn.length > 0 ? (
                    <UsageList handle={handle} usedIn={file.usedIn} />
                  ) : (
                    <Text as="p" tone="subdued">
                      {t('files.used.nowhere')}
                    </Text>
                  )}
                </div>
                {canManage ? (
                  <BlockStack gap="200">
                    <InlineStack gap="200">
                      <Button size="slim" disabled={busy !== null} onClick={() => void toggleArchived()}>
                        {file.status === 'archived' ? t('files.restore') : t('files.archive')}
                      </Button>
                      <Button size="slim" tone="critical" disabled={busy !== null} onClick={() => onDelete(file.id)}>
                        {t('files.delete')}
                      </Button>
                    </InlineStack>
                    <Text as="p" variant="bodySm" tone="subdued">
                      {t('files.archive.note')}
                    </Text>
                  </BlockStack>
                ) : null}
              </BlockStack>
            </div>
          </div>
        )}
      </BlockStack>
    </Modal>
  );
}

const STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-5, 0],
  ArrowRight: [5, 0],
  ArrowUp: [0, -5],
  ArrowDown: [0, 5],
};
const percent = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

function Preview({
  file,
  focal,
  onPick,
}: {
  readonly file: FileDetailDto;
  readonly focal: Point | null;
  readonly onPick?: (point: Point) => void;
}) {
  const t = useTranslate();
  if (file.mimeType.startsWith('video/')) {
    return <video src={file.url} controls style={{ width: '100%', maxHeight: 420 }} />;
  }
  if (!isPicture(file.mimeType)) return null;

  const pickAt = (element: HTMLElement, clientX: number, clientY: number) => {
    const box = element.getBoundingClientRect();
    onPick?.({
      x: percent(((clientX - box.left) / box.width) * 100),
      y: percent(((clientY - box.top) / box.height) * 100),
    });
  };
  // eslint-disable-next-line @next/next/no-img-element -- served by the API
  const picture = <img src={file.url} alt={file.alt} draggable={false} style={{ display: 'block', maxWidth: '100%', maxHeight: 420 }} />;
  if (!onPick) return picture;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={
        focal ? t('files.focal.at', { x: focal.x, y: focal.y }) : t('files.focal.unset')
      }
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pickAt(event.currentTarget, event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (event.buttons === 1) pickAt(event.currentTarget, event.clientX, event.clientY);
      }}
      onKeyDown={(event) => {
        const step = STEPS[event.key];
        if (!step) return;
        event.preventDefault();
        const from = focal ?? { x: 50, y: 50 };
        onPick({ x: percent(from.x + step[0]), y: percent(from.y + step[1]) });
      }}
      style={{ position: 'relative', width: 'fit-content', maxWidth: '100%', cursor: 'crosshair', touchAction: 'none' }}
    >
      {picture}
      {focal ? (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `${focal.x}%`,
            top: `${focal.y}%`,
            width: 22,
            height: 22,
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            border: `3px solid ${color('surface')}`,
            boxShadow: `0 0 0 2px ${color('text')}`,
            pointerEvents: 'none',
          }}
        />
      ) : null}
    </div>
  );
}
