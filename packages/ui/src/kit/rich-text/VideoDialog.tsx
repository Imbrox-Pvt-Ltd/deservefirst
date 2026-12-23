'use client';

/**
 * UI · kit/rich-text/VideoDialog.tsx
 * Asks for a video: a link to a known host, or one of the store's own files.
 *
 * A file is shown here before it is inserted. That is also how its size is
 * learned, which keeps the page from jumping when the player loads, and how
 * somebody finds out now, not after publishing, that a browser cannot play it.
 * Layer: ui.
 */

import { useState, type ReactNode } from 'react';

import { sanitiseRichText, videoEmbedFrom } from '@deservefirst/contracts';

import { useTranslate } from '../../i18n/provider';
import { Button } from '../Button';
import { BlockStack, InlineStack } from '../Stack';
import { Text } from '../Text';
import { TextField } from '../TextField';
import type { RichTextImagePickerProps } from '../RichTextEditor';
import { Ask, markup } from './dialogs';

export interface RichTextVideo {
  readonly url: string;
  readonly name: string;
}

export interface RichTextVideoPickerProps {
  readonly onSelect: (video: RichTextVideo) => void;
  readonly onClose: () => void;
}

export function VideoDialog({
  renderVideoPicker, renderImagePicker, onSubmit, onClose,
}: {
  readonly renderVideoPicker?: (props: RichTextVideoPickerProps) => ReactNode;
  readonly renderImagePicker?: (props: RichTextImagePickerProps) => ReactNode;
  readonly onSubmit: (html: string) => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [address, setAddress] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [file, setFile] = useState<RichTextVideo | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [size, setSize] = useState<{ readonly width: string; readonly height: string } | null>(null);
  const [unplayable, setUnplayable] = useState(false);
  const [choosing, setChoosing] = useState<'file' | 'cover' | null>(null);

  const submit = () => {
    const name = title.trim() || t('richtext.video');
    if (file) {
      const html = `${markup('video', { src: file.url, ...(cover ? { poster: cover } : {}), title: name, ...size })}</video>`;
      return onSubmit(sanitiseRichText(html, 'staffContent').html);
    }
    const src = videoEmbedFrom(address);
    if (!src) return setError(t('richtext.video.invalid'));
    onSubmit(`${markup('iframe', { src, title: name })}</iframe>`);
  };
  const choose = (next: RichTextVideo | null) => {
    setFile(next);
    setSize(null);
    setUnplayable(false);
    setError(undefined);
    if (!next) setCover(null);
  };

  return (
    <>
      <Ask
        title={t('richtext.video.add')} onClose={onClose}
        primary={{ content: t('richtext.insert'), onAction: submit }}
      >
        {file ? (
          <BlockStack gap="200">
            <video
              key={file.url}
              src={file.url}
              poster={cover ?? undefined}
              controls
              preload="metadata"
              playsInline
              aria-label={file.name}
              style={{ width: '100%', maxHeight: 240, background: '#000' }}
              onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => {
                // Sound alone in a video file has no picture to size.
                if (videoWidth > 0) setSize({ width: String(videoWidth), height: String(videoHeight) });
              }}
              onError={() => setUnplayable(true)}
            />
            <Text as="p" variant="bodySm" tone={unplayable ? 'caution' : 'subdued'}>
              {unplayable ? t('richtext.video.file.unplayable') : file.name}
            </Text>
            <InlineStack gap="200">
              {renderImagePicker ? (
                <Button size="slim" onClick={() => setChoosing('cover')}>
                  {t(cover ? 'richtext.video.cover.change' : 'richtext.video.cover.add')}
                </Button>
              ) : null}
              {cover ? (
                <Button size="slim" onClick={() => setCover(null)}>{t('richtext.video.cover.remove')}</Button>
              ) : null}
              <Button size="slim" onClick={() => choose(null)}>{t('richtext.video.file.remove')}</Button>
            </InlineStack>
          </BlockStack>
        ) : (
          <>
            <TextField
              label={t('richtext.video.address')} value={address} onChange={setAddress} error={error}
              autoFocus autoComplete="off" helpText={t('richtext.video.help')}
            />
            {renderVideoPicker ? (
              <div>
                <Button size="slim" onClick={() => setChoosing('file')}>{t('richtext.video.file.choose')}</Button>
              </div>
            ) : null}
          </>
        )}
        <TextField
          label={t('richtext.video.title')} value={title} onChange={setTitle} autoComplete="off"
          helpText={t('richtext.video.title.help')}
        />
      </Ask>
      {choosing === 'file' && renderVideoPicker
        ? renderVideoPicker({ onClose: () => setChoosing(null), onSelect: choose })
        : null}
      {choosing === 'cover' && renderImagePicker
        ? renderImagePicker({
            onClose: () => setChoosing(null),
            onSelect: ({ url }) => {
              setCover(url);
              setChoosing(null);
            },
          })
        : null}
    </>
  );
}
