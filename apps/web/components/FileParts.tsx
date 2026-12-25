'use client';

/**
 * Web · components/FileParts.tsx
 * What the library and the picker both draw: a thumbnail, a place to drop
 * files, the progress of an upload, and the list of places a file is used.
 * Layer: web.
 */

import {
  Banner,
  BlockStack,
  Button,
  InlineStack,
  Link,
  RADIUS,
  SPACE,
  SettingsRow,
  SettingsRows,
  Text,
  color,
  useTranslate,
} from '@deservefirst/ui';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';

import {
  failureText,
  isPicture,
  thumbnailOf,
  usagePath,
  type FileUsageDto,
} from '../lib/media';
import type { Upload } from './use-uploads';

export function FileThumb({
  file,
  size,
}: {
  readonly file: { url: string; mimeType: string; name: string; alt: string };
  /** Pixels for a table row; `fill` takes the width of its tile. */
  readonly size: number | 'fill';
}) {
  const box = {
    display: 'flex',
    boxSizing: 'border-box',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
    borderRadius: RADIUS['200'],
    background: color('surfaceSecondary'),
    border: `1px solid ${color('border')}`,
    ...(size === 'fill' ? { width: '100%', aspectRatio: '1' } : { width: size, height: size }),
  } as const;

  if (!isPicture(file.mimeType)) {
    const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toUpperCase().slice(0, 4);
    return (
      <span style={box} aria-hidden="true">
        <Text as="span" variant="bodySm" tone="subdued">
          {extension}
        </Text>
      </span>
    );
  }
  return (
    <span style={box}>
      {/* eslint-disable-next-line @next/next/no-img-element -- served and sized by the API */}
      <img
        src={thumbnailOf(file, size === 'fill' ? 400 : size * 2)}
        alt={file.alt}
        loading="lazy"
        decoding="async"
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </span>
  );
}

/** Its children, plus the ability to drop files on them. */
export function DropArea({
  disabled,
  onFiles,
  children,
}: {
  readonly disabled: boolean;
  readonly onFiles: (files: readonly File[]) => void;
  readonly children: ReactNode;
}) {
  const t = useTranslate();
  const [over, setOver] = useState(false);
  // Entering a child fires a leave on its parent, so the edges are counted.
  const depth = useRef(0);
  if (disabled) return <>{children}</>;

  const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  const reset = () => {
    depth.current = 0;
    setOver(false);
  };

  return (
    <div
      onDragEnter={(event) => {
        if (!carriesFiles(event)) return;
        depth.current += 1;
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!carriesFiles(event)) return;
        depth.current -= 1;
        if (depth.current <= 0) reset();
      }}
      onDragOver={(event) => {
        if (carriesFiles(event)) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        reset();
        onFiles([...event.dataTransfer.files]);
      }}
      style={{ position: 'relative' }}
    >
      {children}
      {over ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            borderRadius: RADIUS['300'],
            border: `2px dashed ${color('text')}`,
            background: color('surfaceSelected'),
            opacity: 0.94,
          }}
        >
          <Text as="p" variant="headingMd">
            {t('files.drop')}
          </Text>
        </div>
      ) : null}
    </div>
  );
}

/** A button that opens the system's own file chooser. */
export function UploadButton({
  accept,
  multiple = true,
  disabled,
  variant,
  label,
  onFiles,
}: {
  readonly accept?: string;
  readonly multiple?: boolean;
  readonly disabled?: boolean;
  readonly variant?: 'primary';
  readonly label: string;
  readonly onFiles: (files: readonly File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        aria-label={label}
        tabIndex={-1}
        accept={accept}
        multiple={multiple}
        style={{ display: 'none' }}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // Emptied so choosing the same file again still counts as a change.
          event.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
      <Button variant={variant} disabled={disabled} onClick={() => input.current?.click()}>
        {label}
      </Button>
    </>
  );
}

export function UploadList({
  uploads,
  onRetry,
  onClear,
  busy,
}: {
  readonly uploads: readonly Upload[];
  readonly onRetry: (key: number) => void;
  readonly onClear: () => void;
  readonly busy: boolean;
}) {
  const t = useTranslate();
  if (uploads.length === 0) return null;
  const done = uploads.filter(({ state }) => state === 'done').length;
  const failed = uploads.filter(({ state }) => state === 'failed').length;
  const unchecked = uploads.filter((upload) => upload.unchecked).map(({ file }) => file.name);

  return (
    <div
      style={{
        padding: SPACE['300'],
        borderRadius: RADIUS['300'],
        border: `1px solid ${color('border')}`,
        background: color('surface'),
      }}
    >
      <BlockStack gap="200">
        <InlineStack align="space-between" blockAlign="center">
          <span role="status">
            <Text as="span" variant="headingSm">
              {failed > 0
                ? t('files.upload.summaryFailed', { done, total: uploads.length, failed })
                : t('files.upload.summary', { done, total: uploads.length })}
            </Text>
          </span>
          {busy ? null : (
            <Button variant="tertiary" size="slim" onClick={onClear}>
              {t('files.upload.dismiss')}
            </Button>
          )}
        </InlineStack>
        {unchecked.length > 0 ? (
          <Banner tone="warning" title={t('files.unchecked.uploads', { names: unchecked.join(', ') })}>
            {t('files.unchecked.body')}
          </Banner>
        ) : null}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflowY: 'auto' }}>
          {uploads.map((upload) => (
            <li key={upload.key} style={{ padding: `${SPACE['100']} 0` }}>
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <Text as="span" variant="bodySm">
                  {upload.file.name}
                </Text>
                {upload.state === 'failed' ? (
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" variant="bodySm" tone="critical">
                      {failureText(t, upload.failure ?? { error: '' })}
                    </Text>
                    <Button
                      variant="tertiary"
                      size="slim"
                      accessibilityLabel={t('files.upload.retryNamed', { name: upload.file.name })}
                      onClick={() => onRetry(upload.key)}
                    >
                      {t('files.upload.retry')}
                    </Button>
                  </InlineStack>
                ) : (
                  <Text as="span" variant="bodySm" tone="subdued">
                    {t(`files.upload.state.${upload.state}`)}
                  </Text>
                )}
              </InlineStack>
              {upload.state === 'sending' || upload.state === 'checking' ? (
                <progress
                  aria-label={t('files.upload.progress', { name: upload.file.name })}
                  max={100}
                  value={Math.round(upload.progress * 100)}
                  style={{ width: '100%', height: 6 }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </BlockStack>
    </div>
  );
}

/**
 * What a place is called, and what kind of place it is. The preferences are one
 * screen per store, and what this person may not read is not named: for both
 * the kind is all there is to say.
 */
function usageWords(usage: FileUsageDto, t: ReturnType<typeof useTranslate>): { title: string; kind?: string } {
  const kind = t(`files.used.${usage.kind}`);
  if (usage.kind === 'preferences' || usage.kind === 'shop' || usage.title === null) return { title: kind };
  return { title: usage.title || t('files.used.untitled'), kind };
}

export function UsageList({
  handle,
  usedIn,
}: {
  readonly handle: string;
  readonly usedIn: readonly FileUsageDto[];
}) {
  const t = useTranslate();
  return (
    <ul style={{ margin: 0, paddingInlineStart: SPACE['400'], maxHeight: 160, overflowY: 'auto' }}>
      {usedIn.map((usage) => {
        const path = usagePath(handle, usage);
        const { title, kind } = usageWords(usage, t);
        return (
          <li key={`${usage.kind}-${usage.id}`}>
            {path ? <Link url={path}>{title}</Link> : title}
            {kind ? ` · ${kind}` : null}
          </li>
        );
      })}
    </ul>
  );
}

/** The same places as the rows of a card of their own. */
export function UsageRows({ handle, usedIn }: { readonly handle: string; readonly usedIn: readonly FileUsageDto[] }) {
  const t = useTranslate();
  return (
    <SettingsRows>
      {usedIn.map((usage) => {
        const { title, kind } = usageWords(usage, t);
        return (
          <SettingsRow
            key={`${usage.kind}-${usage.id}`}
            href={usagePath(handle, usage) ?? undefined}
            name={title}
            end={kind}
          />
        );
      })}
    </SettingsRows>
  );
}
