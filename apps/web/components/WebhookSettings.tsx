'use client';

/**
 * Web · components/WebhookSettings.tsx
 * The Notifications section's webhook panel: which endpoints this store has
 * registered, and what actually happened to the last few deliveries.
 *
 * The delivery log is the reason this screen exists. Registering an endpoint is
 * a two-field form anybody can build; the question a merchant actually arrives
 * with is "the partner says they never got it" — and answering that needs the
 * attempt count, the status the receiver returned, and the ability to send it
 * again without asking us.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Box,
  IndexTable,
  InlineStack,
  Select,
  SettingsCard,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { addWebhook } from '../app/actions/webhook-registration';
import { removeWebhook, replayDelivery } from '../app/actions/webhooks';
import { wordsFor } from '../lib/declared-words';
import type { WebhookDeliveryDto, WebhookEventDto, WebhookSubscriptionDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface WebhookSettingsProps {
  readonly handle: string;
  readonly subscriptions: readonly WebhookSubscriptionDto[];
  readonly deliveries: readonly WebhookDeliveryDto[];
  /** Event types modules have declared, so the field is a real list. */
  readonly eventTypes: readonly WebhookEventDto[];
  readonly canManage: boolean;
}

const SUBSCRIPTION_TONE = {
  active: 'success',
  paused: 'attention',
  disabled: 'critical',
} as const;

const DELIVERY_TONE = {
  delivered: 'success',
  pending: 'attention',
  failed: 'warning',
  dead: 'critical',
} as const;

export function WebhookSettings({
  handle,
  subscriptions,
  deliveries,
  eventTypes,
  canManage,
}: WebhookSettingsProps) {
  const router = useRouter();
  const t = useTranslate();
  const [eventType, setEventType] = useState(eventTypes[0]?.type ?? '');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  useUnsavedChanges(url.trim() !== '');
  /**
   * Held in component state, never re-fetched.
   *
   * This is the only copy that will ever exist on this side: the API returns the
   * secret from the create call and from nowhere else. Navigating away loses it,
   * which is why the banner says so rather than quietly disappearing.
   */
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);

  /** What happened, in words. Its code is what the request carries, so it is shown too. */
  const nameOf = (type: string) =>
    wordsFor(t, `webhooks.event.${type}`, eventTypes.find((event) => event.type === type)?.label ?? type);
  const eventCell = (type: string, more?: string) => (
    <BlockStack gap="50">
      <Text as="span" fontWeight="medium">
        {nameOf(type)}
      </Text>
      {[type, more].filter(Boolean).map((code) => (
        <Text key={code} as="span" tone="subdued" variant="bodySm" breakWord>
          {code}
        </Text>
      ))}
    </BlockStack>
  );

  const submit = () =>
    startTransition(async () => {
      setError(null);
      const result = await addWebhook(handle, { eventType, url: url.trim() });
      if (!result.ok) {
        setError(result.error ? t(result.error) : t('state.actionFailed'));
        return;
      }
      setIssuedSecret(result.data?.secret ?? null);
      setUrl('');
      router.refresh();
    });

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error ?? t('webhooks.failed'));
      router.refresh();
    });

  return (
    <BlockStack gap="400">
      {error ? (
        <Banner tone="critical" title={t('webhooks.failed.title')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      {issuedSecret ? (
        <Banner tone="warning" title={t('webhooks.secret.title')}>
          <BlockStack gap="200">
            <Text as="p">
              {t('webhooks.secret.lead')} <code>df-webhook-signature</code>{' '}
              {t('webhooks.secret.tail')}
            </Text>
            <Box background="surfaceSecondary" padding="300" borderRadius="200">
              <Text as="p" fontWeight="medium" breakWord>
                <code>{issuedSecret}</code>
              </Text>
            </Box>
          </BlockStack>
        </Banner>
      ) : null}

      <SettingsCard title={t('webhooks.title')}>
        <BlockStack gap="400">
          <Text as="p" tone="subdued">
            {t('webhooks.subtitle.lead')} <code>df-webhook-event-id</code>{' '}
            {t('webhooks.subtitle.tail')}
          </Text>

          {subscriptions.length === 0 ? (
            <Text as="p" tone="subdued">
              {t('webhooks.empty')}
            </Text>
          ) : (
            <IndexTable
              resourceName={{ singular: t('webhooks.singular'), plural: t('webhooks.plural') }}
              itemCount={subscriptions.length}
              selectable={false}
              headings={[
                { title: t('webhooks.column.event') },
                { title: t('webhooks.column.endpoint') },
                { title: t('webhooks.column.status') },
                { title: '' },
              ]}
            >
              {subscriptions.map((subscription, index) => (
                <IndexTable.Row id={subscription.id} key={subscription.id} position={index}>
                  <IndexTable.Cell>
                    {eventCell(subscription.eventType)}
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" breakWord>
                      {subscription.url}
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <BlockStack gap="100">
                      <Badge tone={SUBSCRIPTION_TONE[subscription.status]}>
                        {t(`webhooks.status.${subscription.status}`)}
                      </Badge>
                      {subscription.disabledReason ? (
                        <Text as="span" tone="subdued" variant="bodySm">
                          {subscription.disabledReason}
                        </Text>
                      ) : null}
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    {canManage ? (
                      <Button
                        variant="tertiary"
                        tone="critical"
                        disabled={pending}
                        onClick={() => run(() => removeWebhook(handle, subscription.id))}
                      >
                        {t('webhooks.remove')}
                      </Button>
                    ) : null}
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          )}

          {canManage ? (
            <BlockStack form gap="300">
              <Text as="h3" variant="headingSm">
                {t('webhooks.add.title')}
              </Text>
              {/*
                * A closed list, not free text. The options come from the
                * manifests of the modules this store actually has enabled, so it
                * is impossible to subscribe to an event nothing will ever emit —
                * which otherwise fails as silence, the hardest thing to debug
                * from the far side of an integration.
                */}
              <Select
                label={t('webhooks.field.event')}
                value={eventType}
                onChange={setEventType}
                options={eventTypes.map(({ type }) => ({ value: type, label: nameOf(type) }))}
                helpText={t('webhooks.field.event.help', { code: eventType })}
              />
              <TextField
                label={t('webhooks.field.url')}
                value={url}
                onChange={setUrl}
                autoComplete="off"
                placeholder={t('webhooks.field.url.placeholder')}
                helpText={t('webhooks.field.url.help')}
              />
              <InlineStack>
                <Button
                  submit
                  variant="primary"
                  disabled={pending || !url.trim() || !eventType.trim()}
                  onClick={submit}
                >
                  {t('webhooks.add.action')}
                </Button>
              </InlineStack>
            </BlockStack>
          ) : null}
        </BlockStack>
      </SettingsCard>

      <SettingsCard title={t('webhooks.deliveries.title')}>
        {deliveries.length === 0 ? (
          <Text as="p" tone="subdued">
            {t('webhooks.deliveries.empty')}
          </Text>
        ) : (
          <IndexTable
            resourceName={{
              singular: t('webhooks.deliveries.singular'),
              plural: t('webhooks.deliveries.plural'),
            }}
            itemCount={deliveries.length}
            selectable={false}
            headings={[
              { title: t('webhooks.column.event') },
              { title: t('webhooks.column.status') },
              { title: t('webhooks.deliveries.column.attempts') },
              { title: t('webhooks.deliveries.column.response') },
              { title: '' },
            ]}
          >
            {deliveries.map((delivery, index) => (
              <IndexTable.Row id={delivery.id} key={delivery.id} position={index}>
                <IndexTable.Cell>
                  {eventCell(delivery.eventType, delivery.eventId)}
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Badge tone={DELIVERY_TONE[delivery.status]}>
                    {t(`webhooks.deliveries.status.${delivery.status}`)}
                  </Badge>
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Text as="span">{String(delivery.attempts)}</Text>
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Text as="span" tone={delivery.error ? 'critical' : undefined}>
                    {delivery.error ?? (delivery.responseStatus === null
                      ? t('webhooks.deliveries.notAttempted')
                      : String(delivery.responseStatus))}
                  </Text>
                </IndexTable.Cell>
                <IndexTable.Cell>
                  {canManage ? (
                    <Button
                      variant="tertiary"
                      disabled={pending}
                      onClick={() => run(() => replayDelivery(handle, delivery.id))}
                    >
                      {t('webhooks.deliveries.replay')}
                    </Button>
                  ) : null}
                </IndexTable.Cell>
              </IndexTable.Row>
            ))}
          </IndexTable>
        )}
      </SettingsCard>
    </BlockStack>
  );
}
