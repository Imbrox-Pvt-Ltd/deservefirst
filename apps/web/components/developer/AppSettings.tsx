'use client';

/**
 * Web · components/developer/AppSettings.tsx
 * An app's credentials.
 *
 * The secret is kept as a digest, so nobody can be shown the one there is. A
 * new one is made by an explicit act, stands in that dialog alone, and is gone
 * when it closes.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, Card, InlineStack, Modal, Page, Text, useTranslate } from '@deservefirst/ui';

import { replaceAppSecret } from '../../app/actions/developer';
import { attempt } from '../../lib/content-attempt';
import { useReaderTime } from '../../lib/reader-time';
import type { AppDetailDto } from '../../lib/types';
import { useFormWork } from '../platform/use-form-work';
import { Copied } from './Facts';

export function AppSettings({ orgId, app, canManage }: {
  readonly orgId: string;
  readonly app: AppDetailDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const time = useReaderTime();
  const [asking, setAsking] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useFormWork(setError);
  const made = app.clientSecretAt ? time(app.clientSecretAt) : null;

  const rotate = () =>
    work(async () => {
      setError(null);
      const result = await attempt(() => replaceAppSecret(orgId, app.id, app.version));
      if (!result.ok || !result.data) {
        setError(t(result.reason ?? 'state.actionFailed', result.params));
        return;
      }
      setSecret(result.data.clientSecret);
      setAsking(false);
    });
  const done = () => {
    setSecret(null);
    router.refresh();
  };

  return (
    <Page
      fullWidth
      title={t('app.settings.title')}
      backAction={{ content: app.name, url: developerPaths.app(orgId, app.id) }}
    >
      <div className="dfd-column">
        <Card>
          <BlockStack gap="400">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">{t('app.credentials.title')}</Text>
              <Text as="p" tone="subdued">{t('app.settings.credentials.body')}</Text>
            </BlockStack>
            <BlockStack gap="100">
              <Text as="h3" tone="subdued">{t('app.credentials.id')}</Text>
              <Copied value={app.clientId} label={t('app.credentials.copy')} />
            </BlockStack>
            <BlockStack gap="100">
              <Text as="h3" tone="subdued">{t('app.secret.label')}</Text>
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <span>
                  <span aria-hidden="true">••••••••••••••••</span>
                  <span className="df-visually-hidden">{t('app.secret.hidden')}</span>
                </span>
                {canManage ? (
                  <Button onClick={() => { setError(null); setAsking(true); }}>{t('app.secret.rotate')}</Button>
                ) : null}
              </InlineStack>
              {made ? <Text as="p" tone="subdued" variant="bodySm">{t('app.secret.created', { when: made })}</Text> : null}
              <Text as="p" tone="subdued" variant="bodySm">{t('app.secret.help')}</Text>
            </BlockStack>
          </BlockStack>
        </Card>
      </div>

      <Modal
        open={asking}
        destructive
        title={t('app.secret.rotate.title')}
        onClose={() => { if (!pending) setAsking(false); }}
        secondaryAction={{ content: t('partnerStores.dev.cancel'), disabled: pending, onAction: () => setAsking(false) }}
        primaryAction={{ content: t('app.secret.rotate'), loading: pending, onAction: rotate }}
      >
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          <Text as="p">{t('app.secret.rotate.body')}</Text>
        </BlockStack>
      </Modal>

      <Modal
        open={secret !== null}
        holdsWork
        title={t('app.secret.new')}
        onClose={done}
        primaryAction={{ content: t('app.secret.done'), onAction: done }}
      >
        <BlockStack gap="300">
          <Text as="p">{t('app.secret.new.body')}</Text>
          {secret === null ? null : <Copied value={secret} label={t('app.secret.copy')} />}
        </BlockStack>
      </Modal>
    </Page>
  );
}
