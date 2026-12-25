'use client';

/**
 * Web · components/FileDetails.tsx
 * One file, large: its picture, name, alt text, focal point, address and the
 * places it is used.
 *
 * A dialog where a file is edited in passing, and a window of its own where the
 * file is what somebody came for.
 *
 * Neither renaming nor replacing changes the address, so every place that shows
 * the file goes on showing it and neither has to be confirmed.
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
import {
  answered,
  downloadOf,
  failureText,
  isPicture,
  isRaster,
  sizeRefusal,
  sizeText,
  type FileDetailDto,
  type FileLimitsDto,
  type MediaFailure,
} from '../lib/media';
import { uploadFileBytes } from '../lib/upload-file';
import { CopyLink } from './CopyLink';
import { UploadButton, UsageList } from './FileParts';
import { FileWindow, Panel } from './FileWindow';
import { useStoreTime } from './StoreTime';
import { useUnsavedChanges } from './platform/UnsavedGuard';

type Point = { readonly x: number; readonly y: number };

export function FileDetails({
  handle,
  id,
  locale,
  canManage: mayManage,
  limits,
  onClose,
  onChanged,
  onDelete,
  alone = false,
}: {
  readonly handle: string;
  readonly id: string;
  readonly locale: string;
  readonly canManage: boolean;
  readonly limits: FileLimitsDto;
  readonly onClose: () => void;
  readonly onChanged: () => void;
  /** Absent where a file is edited in passing: it is archived and deleted in Files. */
  readonly onDelete?: (id: string) => void;
  /** The window is this file's: `onClose` leads out of it, and asks about unsaved text itself. */
  readonly alone?: boolean;
}) {
  const t = useTranslate();
  const when = useStoreTime();
  const [file, setFile] = useState<FileDetailDto | null>(null);
  const [name, setName] = useState('');
  const [alt, setAlt] = useState('');
  const [focal, setFocal] = useState<Point | null>(null);
  const [busy, setBusy] = useState<'saving' | 'replacing' | 'status' | null>(null);
  const [progress, setProgress] = useState(0);
  const [held, setHeld] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const canManage = mayManage && file?.locked === false;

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
    setAsking(false);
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
    const refused = sizeRefusal(chosen, limits);
    if (refused) return setError(failureText(t, refused));
    setBusy('replacing');
    setProgress(0);
    setError(null);
    const result = await answered(uploadFileBytes({
      handle,
      file: chosen,
      replaces: { id: file.id, version: file.version },
      onProgress: setProgress,
      onHeld: setHeld,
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

  // A server that cannot crop would do nothing with a focal point.
  const picking = canManage && limits.resizesImages && file !== null && isRaster(file.mimeType);

  const close = () => (dirty && !asking ? setAsking(true) : onClose());
  const saveOff = !dirty || busy !== null || name.trim() === '';
  const discard = () => {
    if (!file) return;
    setName(file.name);
    setAlt(file.alt);
    setFocal(file.focalPoint);
    setError(null);
  };

  const messages = (
    <>
      {error ? <Banner tone="critical">{error}</Banner> : null}
      {/* Stays in sight: the field somebody just saved may be far below the top. */}
      <div role="status" style={{ position: 'sticky', top: 0, zIndex: 1 }}>
        {notice && !dirty && !error ? <Banner tone="success">{notice}</Banner> : null}
      </div>
      {mayManage && file?.locked ? (
        <Banner tone="info" title={t('cms.readOnly.title')}>
          {t('content.live.file')}
        </Banner>
      ) : null}
      {file?.unchecked ? (
        <Banner tone="warning" title={t('files.unchecked.title')}>
          {t('files.unchecked.body')}
        </Banner>
      ) : null}
    </>
  );
  const waiting = error ? null : <Spinner accessibilityLabel={t('files.loading')} />;
  const picture = file ? (
    <Preview
      file={file}
      focal={picking ? focal : null}
      onPick={picking ? setFocal : undefined}
      height={alone ? 'max(240px, calc(100dvh - 200px))' : 420}
    />
  ) : null;
  const focalHelp = picking ? (
    <InlineStack align="space-between" blockAlign="center" gap="200">
      <Text as="span" variant="bodySm" tone="subdued">
        {t('files.focal.help')}
      </Text>
      {focal ? (
        <Button variant="tertiary" size="slim" onClick={() => setFocal(null)}>
          {t('files.focal.remove')}
        </Button>
      ) : null}
    </InlineStack>
  ) : null;
  const facts = file ? (
    <Text as="p" variant="bodySm" tone="subdued">
      {[
        file.mimeType,
        file.width && file.height ? `${file.width} × ${file.height}` : null,
        sizeText(file.sizeBytes, locale),
        when(file.createdAt),
      ]
        .filter(Boolean)
        .join(' · ')}
    </Text>
  ) : null;
  const links = file ? (
    <>
      <CopyLink url={file.url} name={file.name} />
      <Button url={file.url} external size="slim">
        {t('files.open')}
      </Button>
      <Button url={downloadOf(file)} size="slim" icon="download">
        {t('files.download')}
      </Button>
    </>
  ) : null;
  const replacing = file && canManage ? (
    <UploadButton
      multiple={false}
      accept={file.mimeType}
      disabled={busy !== null || dirty}
      label={busy !== 'replacing' ? t('files.replace') : held ? t('files.upload.state.held') : `${t('files.replacing')} ${Math.round(progress * 100)}%`}
      onFiles={(files) => void replace(files[0])}
    />
  ) : null;
  const replaceHelp = canManage ? (
    <Text as="p" variant="bodySm" tone="subdued">
      {t('files.replace.help')}
    </Text>
  ) : null;
  const fields = file ? (
    <>
      <TextField
        label={t('files.name')}
        value={name}
        onChange={setName}
        maxLength={255}
        disabled={!canManage}
        helpText={t('files.name.help')}
      />
      {isPicture(file.mimeType) ? (
        <TextField
          label={t('files.alt')}
          value={alt}
          onChange={setAlt}
          multiline={3}
          maxLength={512}
          disabled={!canManage}
          helpText={t('files.alt.help')}
        />
      ) : null}
    </>
  ) : null;
  const uses = file ? (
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
  ) : null;
  const keeping = file && canManage && onDelete ? (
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
  ) : null;

  if (alone) {
    return (
      <FileWindow
        title={file?.name ?? t('files.details')}
        onExit={onClose}
        actions={
          <>
            {dirty ? (
              <Button size="slim" disabled={busy !== null} onClick={discard}>{t('files.discard')}</Button>
            ) : null}
            {canManage ? (
              <Button size="slim" variant="primary" loading={busy === 'saving'} disabled={saveOff} onClick={() => void save()}>
                {t('files.save')}
              </Button>
            ) : null}
          </>
        }
        picture={file === null ? waiting : picture}
        under={focalHelp}
      >
        {messages}
        {file ? (
          <>
            <Panel title={t('files.information')}>
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!saveOff) void save();
                }}
              >
                <BlockStack gap="300">{fields}</BlockStack>
              </form>
              {facts}
              {uses}
            </Panel>
            <Panel title={t('files.file')}>
              <InlineStack gap="200">{links}{replacing}</InlineStack>
              {replaceHelp}
              {keeping}
            </Panel>
          </>
        ) : null}
      </FileWindow>
    );
  }

  return (
    <Modal
      open
      size="large"
      title={file?.name ?? t('files.details')}
      onClose={close}
      secondaryAction={{ content: asking ? t('files.discard') : t('files.close'), onAction: close }}
      primaryAction={
        canManage
          ? { content: t('files.save'), onAction: () => void save(), loading: busy === 'saving', disabled: saveOff }
          : undefined
      }
    >
      <BlockStack gap="300">
        {messages}
        {asking && dirty ? <Banner tone="warning">{t('files.discard.body')}</Banner> : null}

        {file === null ? waiting : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <BlockStack gap="200">
                {picture}
                {focalHelp}
                {facts}
                <InlineStack gap="200">{links}{replacing}</InlineStack>
                {replaceHelp}
              </BlockStack>
            </div>

            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <BlockStack gap="300">
                {fields}
                {uses}
                {keeping}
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
  height,
}: {
  readonly file: FileDetailDto;
  readonly focal: Point | null;
  readonly onPick?: (point: Point) => void;
  /** The most it may take. */
  readonly height: number | string;
}) {
  const t = useTranslate();
  if (file.mimeType.startsWith('video/')) {
    return <video src={file.url} controls style={{ width: '100%', maxHeight: height }} />;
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
  const picture = <img src={file.url} alt={file.alt} draggable={false} style={{ display: 'block', maxWidth: '100%', maxHeight: height }} />;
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
