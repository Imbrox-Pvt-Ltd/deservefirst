'use client';

/**
 * Web · components/content/PictureCard.tsx
 * A post's picture: dropped here, chosen from the library, or taken away.
 *
 * A dropped file goes to the library first, by the same way as every other
 * upload, and is only then named by the post. Whoever may not upload is not
 * told to drop one; the API refuses it either way.
 * Layer: web.
 */

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { BlockStack, Button, Card, InlineStack, Text, TextField, useTranslate } from '@deservefirst/ui';

import type { PostImage } from '../../lib/content-admin';
import { isAccepted } from '../../lib/media';
import { DropArea, UploadList } from '../FileParts';
import { useUploads } from '../use-uploads';
import { ImageChooser } from './ImageChooser';
import { StoredPicture } from './StoredPicture';

/** The server knows them, and is the judge here. */
const LIMITS = { maxBytes: Number.POSITIVE_INFINITY, maxVideoBytes: Number.POSITIVE_INFINITY };

export function PictureCard({ value, onChange, disabled, mayUpload, error }: {
  readonly value: PostImage | null;
  onChange(next: PostImage | null): void;
  readonly disabled: boolean;
  /** Whether this person may add files to the library. */
  readonly mayUpload: boolean;
  readonly error?: string;
}) {
  const t = useTranslate();
  const handle = String(useParams().handle ?? '');
  const [choosing, setChoosing] = useState(false);
  const [notPicture, setNotPicture] = useState(false);
  /** Uploaded, and waiting for a save that is under way: its answer replaces the form. */
  const [arrived, setArrived] = useState<PostImage | null>(null);
  useEffect(() => {
    if (!arrived || disabled) return;
    setArrived(null);
    onChange(arrived);
  }, [arrived, disabled, onChange]);
  const queue = useUploads({
    handle,
    limits: LIMITS,
    onUploaded: ({ id, url, alt, mimeType }) => {
      if (isAccepted(mimeType, 'image/*')) setArrived({ fileId: id, url, alt });
      else setNotPicture(true);
    },
  });
  const drop = (files: readonly File[]) => {
    if (queue.busy) return;
    const picture = files.find(({ type }) => isAccepted(type, 'image/*'));
    setNotPicture(!picture);
    if (picture) queue.add([picture]);
  };
  const problem = error ?? (notPicture ? t('cms.image.notPicture') : undefined);

  return (
    <Card title={t('cms.image.title')}>
      <DropArea disabled={!mayUpload || disabled} onFiles={drop}>
        <BlockStack gap="300">
          {value ? (
            <>
              <StoredPicture
                src={value.url}
                alt={value.alt}
                style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 8 }}
              />
              <TextField
                label={t('cms.image.alt')}
                value={value.alt}
                autoComplete="off"
                disabled={disabled}
                onChange={(alt) => onChange({ ...value, alt })}
                helpText={t('cms.image.alt.help')}
              />
              <InlineStack gap="200">
                <Button size="slim" disabled={disabled || queue.busy} onClick={() => setChoosing(true)}>
                  {t('cms.image.change')}
                </Button>
                <Button size="slim" disabled={disabled || queue.busy} onClick={() => onChange(null)}>
                  {t('cms.image.remove')}
                </Button>
              </InlineStack>
            </>
          ) : (
            <div className="df-dropbox df-dropbox--picture">
              <Button disabled={disabled} loading={queue.busy} onClick={() => setChoosing(true)}>
                {t('cms.image.add')}
              </Button>
              {mayUpload && !disabled ? (
                <Text as="p" tone="subdued" variant="bodySm">{t('cms.image.drop')}</Text>
              ) : null}
            </div>
          )}
          <UploadList
            uploads={queue.uploads.filter(({ state, unchecked }) => state !== 'done' || unchecked)}
            onRetry={queue.retry}
            onClear={queue.clear}
            busy={queue.busy}
          />
          {problem ? (
            <div role="alert">
              <Text as="p" tone="critical" variant="bodySm">{problem}</Text>
            </div>
          ) : null}
        </BlockStack>
      </DropArea>
      {choosing ? (
        <ImageChooser
          onClose={() => setChoosing(false)}
          onSelect={(image) => {
            setNotPicture(false);
            onChange(image);
            setChoosing(false);
          }}
        />
      ) : null}
    </Card>
  );
}
