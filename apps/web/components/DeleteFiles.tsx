'use client';

/**
 * Web · components/DeleteFiles.tsx
 * Asks before deleting files, and says what would lose its picture.
 *
 * The usage is read when the question is asked, not when the list was drawn: a
 * file can be put in a post after this screen loaded. Deleting waits for the
 * answer, so nobody confirms before the warning has had a chance to appear.
 * Layer: web.
 */

import { Banner, BlockStack, Modal, Spinner, Text, useTranslate } from '@deservefirst/ui';
import { useEffect, useState } from 'react';

import { deleteFiles, filesUsage } from '../app/actions/media-library';
import { failureText, type FileUsageDto } from '../lib/media';
import { UsageList } from './FileParts';

interface UsedFile {
  readonly id: string;
  readonly name: string;
  readonly usedIn: readonly FileUsageDto[];
  /** Shown on the site, and this person may not publish: the server keeps it. */
  readonly locked?: boolean;
}

export function DeleteFiles({
  handle,
  ids,
  onClose,
  onDeleted,
}: {
  readonly handle: string;
  readonly ids: readonly string[];
  readonly onClose: () => void;
  readonly onDeleted: () => void;
}) {
  const t = useTranslate();
  const [used, setUsed] = useState<readonly UsedFile[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void filesUsage(handle, ids).then((result) => {
      if (!current) return;
      if (result.ok) setUsed(result.data.filter((file) => file.usedIn.length > 0));
      else setError(failureText(t, result));
    });
    return () => {
      current = false;
    };
  }, [handle, ids, t]);

  const kept = used?.filter((file) => file.locked).length ?? 0;

  const confirm = async () => {
    setDeleting(true);
    setError(null);
    const result = await deleteFiles(handle, ids);
    setDeleting(false);
    if (!result.ok) return setError(failureText(t, result));
    if (result.data.failed.length > 0) {
      return setError(t('files.delete.someFailed', { count: result.data.failed.length }));
    }
    onDeleted();
  };

  return (
    <Modal
      open
      destructive
      title={ids.length === 1 ? t('files.delete.titleOne') : t('files.delete.title', { count: ids.length })}
      onClose={onClose}
      secondaryAction={{ content: t('files.cancel'), onAction: onClose, disabled: deleting }}
      primaryAction={{
        content: t('files.delete'),
        onAction: () => void confirm(),
        loading: deleting,
        disabled: used === null || kept === ids.length,
      }}
    >
      <BlockStack gap="300">
        {error ? <Banner tone="critical">{error}</Banner> : null}
        {used === null && !error ? <Spinner size="small" accessibilityLabel={t('files.used.checking')} /> : null}
        {kept > 0 ? (
          <Banner tone="info" title={t('files.delete.kept', { count: kept })}>
            {t('content.live.file')}
          </Banner>
        ) : null}
        {used && used.length > 0 ? (
          <Banner tone="warning" title={t('files.delete.usedTitle')}>
            <BlockStack gap="200">
              <Text as="p">{t('files.delete.usedBody')}</Text>
              <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                {used.map((file) => (
                  <div key={file.id}>
                    <Text as="p" variant="headingSm">
                      {file.name}
                    </Text>
                    <UsageList handle={handle} usedIn={file.usedIn} />
                  </div>
                ))}
              </div>
            </BlockStack>
          </Banner>
        ) : null}
        <Text as="p">{t('files.delete.body')}</Text>
      </BlockStack>
    </Modal>
  );
}
