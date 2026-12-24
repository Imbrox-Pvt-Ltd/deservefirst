'use client';

/**
 * Web · components/PlatformApps.tsx
 * Every app on the platform, and the switch that stops one.
 *
 * The install count is shown beside the button on purpose. Suspending an app
 * running on four hundred stores is a different act from suspending one running
 * on none, and an operator should see which before they decide rather than
 * after. It is the only number on this screen and it is there to slow the click
 * down.
 * Layer: web.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Badge, Banner, BlockStack, Button, Card, EmptyState, IndexTable, Modal, Page, Text, TextField, useTranslate } from '@deservefirst/ui';

import { setSuspension, type OperatorResult } from '../app/actions/platform';
import { unansweredKey } from '../lib/content-attempt';
import type { PlatformAppDto } from '../lib/types';

const TONE = { published: 'success', draft: undefined, suspended: 'critical' } as const;

export function PlatformApps({ apps }: { apps: readonly PlatformAppDto[] }) {
  const router = useRouter();
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [suspending, setSuspending] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const run = (appId: string, suspend: boolean) =>
    startTransition(async () => {
      setError(null);
      const result = await setSuspension(appId, { suspend, reason }).catch(
        (cause: unknown): OperatorResult => ({ ok: false, error: { message: unansweredKey(cause) } }),
      );
      if (!result.ok) {
        setError(
          result.error
            ? t(result.error.message, result.error.messageValues)
            : t('state.actionFailed'),
        );
        return;
      }
      setSuspending(null);
      setReason('');
      router.refresh();
    });

  const suspendingApp = apps.find((app) => app.id === suspending);

  return (
    <Page title={t('nav.section.apps')}>
      <BlockStack gap="400">
        {error && !suspendingApp ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card padding="0">
          {apps.length === 0 ? (
            <EmptyState heading={t('platform.apps.empty')} description={t('platform.apps.empty.body')} />
          ) : (
            <IndexTable
              resourceName={{ singular: t('platform.apps.singular'), plural: t('platform.apps.plural') }}
              itemCount={apps.length}
              selectable={false}
              headings={[
                { title: t('platform.apps.column.app') },
                { title: t('platform.apps.column.status') },
                { title: t('platform.apps.column.stores') },
                { title: '' },
              ]}
            >
              {apps.map((app, index) => (
                <IndexTable.Row id={app.id} key={app.id} position={index}>
                  <IndexTable.Cell>
                    <BlockStack gap="100">
                      <Text as="span" fontWeight="medium">
                        {app.name}
                      </Text>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {app.requestedScopes.join(', ') || t('platform.apps.noScopes')}
                      </Text>
                      {app.suspendedReason ? (
                        <Text as="span" tone="critical" variant="bodySm">
                          {app.suspendedReason}
                        </Text>
                      ) : null}
                    </BlockStack>
                  </IndexTable.Cell>

                  <IndexTable.Cell>
                    <Badge tone={TONE[app.status]}>{t(`apps.status.${app.status}`)}</Badge>
                  </IndexTable.Cell>

                  <IndexTable.Cell>
                    {/*
                      * The blast radius, next to the button that triggers it.
                      */}
                    <Text as="span" fontWeight={app.installCount > 0 ? 'medium' : undefined}>
                      {String(app.installCount)}
                    </Text>
                  </IndexTable.Cell>

                  <IndexTable.Cell>
                    {app.status === 'suspended' ? (
                      <Button
                        variant="tertiary"
                        disabled={pending}
                        onClick={() => run(app.id, false)}
                      >
                        {t('platform.apps.resume')}
                      </Button>
                    ) : (
                      <Button
                        variant="tertiary"
                        tone="critical"
                        disabled={pending}
                        onClick={() => {
                          setSuspending(app.id);
                          setReason('');
                          setError(null);
                        }}
                      >
                        {t('platform.apps.suspend')}
                      </Button>
                    )}
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          )}
        </Card>
      </BlockStack>

      <Modal
        open={suspendingApp !== undefined}
        destructive
        title={t('platform.apps.suspend.title', { name: suspendingApp?.name ?? '' })}
        onClose={() => {
          if (!pending) setSuspending(null);
        }}
        secondaryAction={{
          content: t('platform.confirm.cancel'),
          disabled: pending,
          onAction: () => setSuspending(null),
        }}
        primaryAction={{
          content: t('platform.apps.suspend.confirm'),
          loading: pending,
          disabled: pending || !reason.trim(),
          onAction: () => {
            if (suspendingApp) run(suspendingApp.id, true);
          },
        }}
      >
        <BlockStack gap="300">
          {error ? (
            <Banner tone="critical" title={t('state.actionFailed')}>
              <Text as="p">{error}</Text>
            </Banner>
          ) : null}
          <Text as="p">
            {suspendingApp?.installCount === 1
              ? t('platform.apps.suspend.body.one')
              : t('platform.apps.suspend.body.many', { count: suspendingApp?.installCount ?? 0 })}
          </Text>
          <TextField
            label={t('platform.reason')}
            value={reason}
            onChange={setReason}
            autoComplete="off"
            multiline={3}
            required
          />
        </BlockStack>
      </Modal>
    </Page>
  );
}
