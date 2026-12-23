'use client';

/**
 * Web · components/content/ImageChooser.tsx
 * Choosing one image from the store's files, or adding one.
 *
 * Deliberately small, and behind one prop shape: the media library owns the
 * full picker, and anything that takes `onSelect` and `onClose` can stand here
 * in its place without a form noticing.
 * Layer: web.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { Banner, BlockStack, Button, InlineStack, Modal, Spinner, Text, TextField, useTranslate } from '@deservefirst/ui';

import { findImages } from '../../app/actions/content-admin';
import { uploadFile } from '../../app/actions/files';
import type { PostImage } from '../../lib/content-admin';
import type { FileDto } from '../../lib/types';

export interface ImageChooserProps {
  readonly handle: string;
  readonly onSelect: (image: PostImage) => void;
  readonly onClose: () => void;
}

const asImage = (file: FileDto): PostImage => ({ fileId: file.id, url: file.url, alt: file.alt ?? '' });

function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function ImageChooser({ handle, onSelect, onClose }: ImageChooserProps) {
  const t = useTranslate();
  const input = useRef<HTMLInputElement>(null);
  const asked = useRef(0);
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<readonly FileDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(
    async (text: string) => {
      const turn = ++asked.current;
      const result = await findImages(text);
      if (turn !== asked.current) return; // A later search has already been asked.
      setFiles(result.data ?? []);
      setError(result.ok ? null : result.reason ? t(result.reason, result.params) : (result.error ?? t('state.actionFailed')));
    },
    [t],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(query), query === '' ? 0 : 250);
    return () => clearTimeout(timer);
  }, [load, query]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const result = await uploadFile(handle, {
        name: file.name,
        mimeType: file.type,
        contentBase64: await base64Of(file),
      });
      if (result.ok && result.data) return onSelect(asImage(result.data));
      setError(result.error ?? t('state.upload.failed', { name: file.name }));
    } catch {
      setError(t('state.upload.failed', { name: file.name }));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Modal
      open
      title={t('cms.images.title')}
      onClose={onClose}
      secondaryAction={{ content: t('cms.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        {error ? (
          <Banner tone="critical">
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <TextField
          label={t('cms.images.search')}
          type="search"
          autoComplete="off"
          value={query}
          onChange={setQuery}
        />
        <InlineStack gap="200">
          <Button loading={uploading} onClick={() => input.current?.click()}>
            {t('cms.images.upload')}
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            data-image-upload
            onChange={(event) => void upload(event.target.files?.[0])}
          />
        </InlineStack>

        {files === null ? (
          <Spinner />
        ) : files.length === 0 ? (
          <Text as="p" tone="subdued">
            {t(query.trim() === '' ? 'cms.images.none' : 'cms.images.noMatch')}
          </Text>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
              gap: 8,
              maxHeight: 320,
              overflowY: 'auto',
            }}
          >
            {files.map((file) => (
              <button
                key={file.id}
                type="button"
                data-picker-file={file.id}
                aria-label={t('cms.images.choose', { name: file.name })}
                onClick={() => onSelect(asImage(file))}
                style={{
                  padding: 0,
                  border: '1px solid var(--df-border)',
                  borderRadius: 6,
                  background: 'var(--df-surface)',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  aspectRatio: '1 / 1',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={file.url}
                  alt=""
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </button>
            ))}
          </div>
        )}
      </BlockStack>
    </Modal>
  );
}
