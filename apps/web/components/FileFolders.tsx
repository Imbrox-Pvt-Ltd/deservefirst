'use client';

/**
 * Web · components/FileFolders.tsx
 * The folders of the media library: the way back up, and the windows that make,
 * rename, fill and delete them.
 *
 * A folder only sorts files. Moving one changes no address, so nothing that
 * shows it notices. Deleting one deletes what is in it, so the question names
 * the numbers, and the server refuses when they have changed since.
 * Layer: web.
 */

import { Banner, BlockStack, Button, Icon, InlineStack, Modal, Spinner, Text, TextField, appLink, color, useTranslate } from '@deservefirst/ui';
import { useEffect, useState, type ReactNode } from 'react';

import {
  createFolder,
  deleteFolder,
  folderContents,
  listFolders,
  moveToFolder,
  renameFolder,
} from '../app/actions/file-folders';
import type { FolderContents, FolderDto } from '../lib/file-folders';
import { answered, failureText, type FilePageDto, type MediaResult } from '../lib/media';
import { UsageList } from './FileParts';

const NAME_LENGTH = 255;

/** The size of a thumbnail, so that names line up. */
export function FolderMark({ size }: { readonly size: number }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        flex: 'none',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        color: color('textSecondary'),
      }}
    >
      <Icon name="folder" size={Math.round(size * 0.6)} outline />
    </span>
  );
}

/**
 * The folders in the dark column beside the sheet: those at the top, and what
 * is in each one on the way to the open folder. A phone has the path instead.
 */
export function FolderTree({
  folders,
  open,
  path,
  address,
  onOpen,
  onNew,
}: {
  readonly folders: readonly FolderDto[];
  /** Empty at the top. */
  readonly open: string;
  readonly path: FilePageDto['path'];
  readonly address: (id: string | null) => string;
  readonly onOpen: (id: string | null) => void;
  readonly onNew?: () => void;
}) {
  const t = useTranslate();
  const onTheWay = new Set(path.map(({ id }) => id));
  const row = (id: string | null, name: string, depth: number) => (
    <a
      key={id ?? ''}
      className="df-settings__row"
      style={{ marginInlineStart: depth * 16 }}
      aria-current={open === (id ?? '') ? 'page' : undefined}
      title={name}
      {...appLink(address(id), () => onOpen(id))}
    >
      <Icon name={id === null ? 'content' : 'folder'} size={16} outline />
      <span className="df-folders__name">{name}</span>
    </a>
  );
  const under = (parentId: string | null, depth: number): ReactNode =>
    folders
      .filter((folder) => folder.parentId === parentId)
      .map((folder) => [row(folder.id, folder.name, depth), onTheWay.has(folder.id) ? under(folder.id, depth + 1) : null]);
  return (
    <div className="df-settings__side df-folders">
      <nav aria-label={t('files.folder.all')} className="df-settings__rail">
        <div className="df-settings__scroll">
          {row(null, t('files.title'), 0)}
          {under(null, 1)}
          {onNew ? (
            <button type="button" className="df-settings__row df-folders__new" onClick={onNew}>
              <Icon name="plus" size={16} outline />
              <span>{t('files.folder.new')}</span>
            </button>
          ) : null}
        </div>
      </nav>
    </div>
  );
}

/** Where one is, and every folder above it. */
export function FolderPath({
  path,
  onOpen,
}: {
  readonly path: FilePageDto['path'];
  /** Null is the library itself. */
  readonly onOpen: (id: string | null) => void;
}) {
  const t = useTranslate();
  if (path.length === 0) return null;
  const above = [{ id: null, name: t('files.title') }, ...path.slice(0, -1)];
  return (
    <nav aria-label={t('files.folder.path')}>
      <InlineStack gap="100" blockAlign="center">
        {above.map((folder) => (
          <InlineStack key={folder.id ?? ''} gap="100" blockAlign="center">
            <Button variant="tertiary" size="slim" onClick={() => onOpen(folder.id)}>
              {folder.name}
            </Button>
            <span aria-hidden="true">/</span>
          </InlineStack>
        ))}
        <span aria-current="page">
          <Text as="span" fontWeight="medium">
            {path[path.length - 1]!.name}
          </Text>
        </span>
      </InlineStack>
    </nav>
  );
}

/** A window that asks for one thing, does it, and stays with the reason when refused. */
function useAsk(onDone: () => void) {
  const t = useTranslate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<MediaResult<unknown>>, refused?: () => void) => {
    setBusy(true);
    setError(null);
    const result = await answered(work());
    setBusy(false);
    if (result.ok) return onDone();
    setError(failureText(t, result));
    refused?.();
  };
  return { busy, error, run, setError };
}

/** Makes a folder in `parentId`, or renames `folder`. */
export function NameFolder({
  handle,
  folder,
  parentId,
  onClose,
  onDone,
}: {
  readonly handle: string;
  readonly folder?: FolderDto;
  readonly parentId: string | null;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const t = useTranslate();
  const [name, setName] = useState(folder?.name ?? '');
  const { busy, error, run } = useAsk(onDone);
  const wanted = name.trim();
  return (
    <Modal
      open
      title={t(folder ? 'files.folder.rename' : 'files.folder.new')}
      onClose={onClose}
      secondaryAction={{ content: t('files.cancel'), onAction: onClose, disabled: busy }}
      primaryAction={{
        content: t(folder ? 'files.save' : 'files.folder.create'),
        loading: busy,
        disabled: wanted === '' || wanted === folder?.name,
        onAction: () =>
          void run(() =>
            folder ? renameFolder(handle, folder.id, wanted, folder.version) : createFolder(handle, wanted, parentId),
          ),
      }}
    >
      <TextField
        label={t('files.folder.name')}
        value={name}
        onChange={setName}
        maxLength={NAME_LENGTH}
        autoComplete="off"
        error={error ?? undefined}
      />
    </Modal>
  );
}

/** Every folder with how deep it is, parents before their children, by name. */
function asTree(folders: readonly FolderDto[], without: readonly string[]) {
  const within = new Map<string | null, FolderDto[]>();
  for (const folder of folders) within.set(folder.parentId, [...(within.get(folder.parentId) ?? []), folder]);
  const walk = (parent: string | null, depth: number): { folder: FolderDto; depth: number }[] =>
    (within.get(parent) ?? [])
      // A folder cannot go into itself, nor into one of its own.
      .filter(({ id }) => !without.includes(id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((folder) => [{ folder, depth }, ...walk(folder.id, depth + 1)]);
  return walk(null, 1);
}

export function MoveFiles({
  handle,
  fileIds,
  folderIds,
  from,
  onClose,
  onDone,
}: {
  readonly handle: string;
  readonly fileIds: readonly string[];
  readonly folderIds: readonly string[];
  /** The open folder, which is no destination; undefined when what is moved is from several. */
  readonly from: string | null | undefined;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const t = useTranslate();
  const [folders, setFolders] = useState<readonly FolderDto[] | null>(null);
  const [to, setTo] = useState<string | null | undefined>(undefined);
  const [newName, setNewName] = useState<string | null>(null);
  const { busy, error, run, setError } = useAsk(onDone);

  useEffect(() => {
    let current = true;
    void answered(listFolders(handle)).then((result) => {
      if (!current) return;
      if (result.ok) setFolders(result.data);
      else setError(failureText(t, result));
    });
    return () => {
      current = false;
    };
  }, [handle, t, setError]);

  const making = newName !== null;
  const wanted = newName?.trim() ?? '';
  // A new folder goes into the chosen one, or beside the others.
  const target = making ? (to ?? null) : to;
  const row = (id: string | null, name: string, depth: number) => (
    <label key={id ?? ''} className="df-foldertree__row" style={{ paddingInlineStart: 8 + depth * 20 }}>
      <input
        type="radio"
        name="df-folder"
        checked={to === id}
        disabled={busy || (id === from && !making)}
        onChange={() => setTo(id)}
      />
      <FolderMark size={20} />
      <span>{name}</span>
    </label>
  );

  return (
    <Modal
      open
      title={t('files.folder.move')}
      onClose={onClose}
      secondaryAction={{ content: t('files.cancel'), onAction: onClose, disabled: busy }}
      primaryAction={{
        content: t(making ? 'files.folder.moveCreate' : 'files.folder.move'),
        loading: busy,
        disabled: target === undefined || (making && wanted === '') || (!making && target === from),
        onAction: () =>
          void run(() =>
            moveToFolder(handle, { fileIds, folderIds, to: target ?? null, ...(making ? { newFolder: wanted } : {}) }),
          ),
      }}
    >
      <BlockStack gap="300">
        {error ? <Banner tone="critical">{error}</Banner> : null}
        {folders === null ? (
          error ? null : <Spinner size="small" accessibilityLabel={t('files.loading')} />
        ) : (
          // The block is for WebKit, which counts the legend twice in a column.
          <div>
            <fieldset className="df-foldertree">
              <legend>{t('files.folder.destination')}</legend>
              {row(null, t('files.title'), 0)}
              {asTree(folders, folderIds).map(({ folder, depth }) => row(folder.id, folder.name, depth))}
            </fieldset>
          </div>
        )}
        {making ? (
          <TextField
            label={t('files.folder.name')}
            value={newName}
            onChange={setNewName}
            maxLength={NAME_LENGTH}
            autoComplete="off"
          />
        ) : (
          <InlineStack>
            <Button size="slim" onClick={() => setNewName('')}>
              {t('files.folder.new')}
            </Button>
          </InlineStack>
        )}
      </BlockStack>
    </Modal>
  );
}

export function DeleteFolder({
  handle,
  folder,
  onClose,
  onDone,
}: {
  readonly handle: string;
  readonly folder: FolderDto;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const t = useTranslate();
  const [held, setHeld] = useState<FolderContents | null>(null);
  const [asked, setAsked] = useState(0);
  const { busy, error, run, setError } = useAsk(onDone);

  useEffect(() => {
    let current = true;
    void answered(folderContents(handle, folder.id)).then((result) => {
      if (!current) return;
      if (result.ok) setHeld(result.data);
      else setError(failureText(t, result));
    });
    return () => {
      current = false;
    };
  }, [handle, folder.id, asked, t, setError]);

  const counted = (kind: 'files' | 'folders', count: number): ReactNode => (
    <li>
      {t('kit.about', { name: t(`files.folder.holds.${kind}`), value: count })}
    </li>
  );

  return (
    <Modal
      open
      destructive
      title={t('files.folder.delete.title', { name: folder.name })}
      onClose={onClose}
      secondaryAction={{ content: t('files.cancel'), onAction: onClose, disabled: busy }}
      primaryAction={{
        content: t('files.folder.delete'),
        loading: busy,
        disabled: held === null || held.locked,
        onAction: () =>
          held &&
          void run(
            () => deleteFolder(handle, folder.id, { files: held.files, folders: held.folders }),
            // Refused when something moved in or out meanwhile: the numbers are read again.
            () => {
              setHeld(null);
              setAsked((times) => times + 1);
            },
          ),
      }}
    >
      <BlockStack gap="300">
        {error ? <Banner tone="critical">{error}</Banner> : null}
        {held === null ? (
          error ? null : <Spinner size="small" accessibilityLabel={t('files.used.checking')} />
        ) : (
          <>
            {held.locked ? <Banner tone="info">{t('content.live.file')}</Banner> : null}
            {held.files + held.folders > 0 ? (
              <>
                <Text as="p">{t('files.folder.delete.body')}</Text>
                <ul>
                  {counted('files', held.files)}
                  {counted('folders', held.folders)}
                </ul>
              </>
            ) : (
              <Text as="p">{t('files.folder.delete.empty')}</Text>
            )}
            {held.usedCount > 0 ? (
              <Banner tone="warning" title={t('files.delete.usedTitle')}>
                <Text as="p">{t('files.delete.usedBody')}</Text>
                <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                  {held.used.map((file) => (
                    <div key={file.id}>
                      <Text as="p" variant="headingSm">
                        {file.name}
                      </Text>
                      <UsageList handle={handle} usedIn={file.usedIn} />
                    </div>
                  ))}
                </div>
                {held.usedCount > held.used.length ? (
                  <Text as="p">{t('files.folder.delete.more', { count: held.usedCount - held.used.length })}</Text>
                ) : null}
              </Banner>
            ) : null}
            <Text as="p">{t('files.delete.body')}</Text>
          </>
        )}
      </BlockStack>
    </Modal>
  );
}
