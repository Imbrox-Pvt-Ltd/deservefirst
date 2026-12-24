'use client';

/**
 * Web · components/UnreadPart.tsx
 * In place of a part of a screen that could not be read just now.
 *
 * The part is not drawn at all: empty fields would say that nothing is stored,
 * and saving them would make it so. Trying again reads this part alone, so the
 * form around it and everything typed there stays.
 *
 * Text kept on this device for the part can only be offered once the part is
 * there to compare it with. Until then the person is told that it is kept.
 * Layer: web.
 */

import { Banner, BlockStack, Button, Card, Text, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';

import type { ContentResult } from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import { useRefusalText } from './content/SaveFrame';
import { AtOffersPlace, useKeptUnder } from './platform/DeviceDraft';

export function UnreadPart<T>({ title, read, onRead, kept = false, keep = '', bare = false }: {
  readonly title: string;
  /** Reads the part. Without one the screen is asked for again. */
  readonly read?: () => Promise<ContentResult<T>>;
  readonly onRead?: (data: T) => void;
  /** Whether text for this part is known to be kept on this device. */
  readonly kept?: boolean;
  /** Or what its translations are kept under, as `post:<id>`. */
  readonly keep?: string;
  /** Inside a card that is there already. */
  readonly bare?: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<ContentResult<never> | null>(null);
  const translated = useKeptUnder('translation', keep);

  const again = () =>
    startTransition(async () => {
      setRefusal(null);
      if (!read) return router.refresh();
      const result = await attempt(read);
      if (result.ok && result.data !== undefined) return onRead?.(result.data);
      setRefusal({ ...result, data: undefined });
    });

  const retry = (
    <div>
      <Button size="slim" loading={pending} onClick={again}>
        {t(pending ? 'platform.retrying' : 'platform.retry')}
      </Button>
    </div>
  );
  const body: ReactNode = (
    <BlockStack gap="200">
      {bare ? <Text as="h2" variant="headingSm">{title}</Text> : null}
      <Text as="p">{t('part.unread')}</Text>
      {refusal ? (
        <div role="alert">
          <Text as="p" tone="critical" variant="bodySm">{refusalText(refusal)}</Text>
        </div>
      ) : null}
      {retry}
    </BlockStack>
  );

  return (
    <>
      {kept || translated ? (
        <AtOffersPlace>
          <Banner tone="warning" title={t('part.unread.kept.title', { part: title })}>
            <BlockStack gap="200">
              <Text as="p">{t('part.unread.kept')}</Text>
              {retry}
            </BlockStack>
          </Banner>
        </AtOffersPlace>
      ) : null}
      {bare ? body : <Card title={title}>{body}</Card>}
    </>
  );
}
