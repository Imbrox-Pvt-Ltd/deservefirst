'use client';

/**
 * Web · components/AppWebhookMonitoring.tsx
 * The endpoints an app registered, and what happened when the platform called them.
 *
 * An app gets its endpoints at install, through `ensureAppSubscription` — so an
 * app with none is the ordinary state of an app nobody has installed, not a
 * fault. The screen says which of those two it is looking at, because "no
 * webhooks" on a page with no explanation reads as a broken feature.
 *
 * A subscription that is failing is what an author comes here for, so failures
 * lead: consecutive failures and the reason a subscription was disabled sit on
 * the row rather than behind it.
 * Layer: web.
 */

import { Badge, BlockStack, Card, IndexTable, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';

export interface AppWebhookSubscriptionDto {
  readonly id: string;
  readonly storeId: string;
  readonly eventType: string;
  readonly url: string;
  readonly status: string;
  readonly consecutiveFailures: number;
  readonly disabledReason: string | null;
}

export interface AppWebhookDeliveryDto {
  readonly id: string;
  readonly subscriptionId: string;
  readonly eventType: string;
  readonly status: string;
  readonly attempts: number;
  readonly responseStatus: number | null;
  readonly error: string | null;
  readonly deliveredAt: string | null;
  readonly nextAttemptAt: string | null;
}

export interface AppWebhookMonitoringDto {
  readonly appName: string;
  readonly installs: number;
  readonly failing: number;
  readonly subscriptions: readonly AppWebhookSubscriptionDto[];
  readonly deliveries: readonly AppWebhookDeliveryDto[];
}

export function AppWebhookMonitoring({
  monitoring,
  backUrl,
}: {
  readonly monitoring: AppWebhookMonitoringDto;
  readonly backUrl: string;
}) {
  const { subscriptions, deliveries } = monitoring;

  const t = useTranslate();

  return (
    <Page
      title={t('error.page.webhooks')}
      subtitle={t('page.app.webhooks.sub', { name: monitoring.appName })}
      backAction={{ content: monitoring.appName, url: backUrl }}
      fullWidth
    >
      <BlockStack gap="500">
        {subscriptions.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                No endpoints registered
              </Text>
              <Text as="p" tone="subdued">
                {/**
                  * The two cases a merchant or author can be in, named. An app
                  * that has never been installed cannot have registered
                  * anything, and saying so is the difference between "not built"
                  * and "nothing has happened yet".
                  */}
                An app registers its endpoints when a store installs it and it asks for topics.
                {monitoring.installs === 0
                  ? ' This app is not installed on any store yet.'
                  : ' This app is installed, but has not asked for any topics.'}
              </Text>
            </BlockStack>
          </Card>
        ) : (
          <BlockStack gap="300">
            <InlineStack gap="300" blockAlign="center">
              <Text as="h2" variant="headingMd">
                Endpoints
              </Text>
              {monitoring.failing > 0 ? (
                <Badge tone="critical">
                  {monitoring.failing === 1 ? '1 failing' : `${monitoring.failing} failing`}
                </Badge>
              ) : (
                <Badge tone="success">All delivering</Badge>
              )}
              <Text as="span" tone="subdued" variant="bodySm">
                across {monitoring.installs} {monitoring.installs === 1 ? 'install' : 'installs'}
              </Text>
            </InlineStack>

            <Card padding="0">
              <IndexTable
                resourceName={{ singular: 'endpoint', plural: 'endpoints' }}
                itemCount={subscriptions.length}
                headings={[
                  { title: t('webhooks.monitor.topic') },
                  { title: t('webhooks.monitor.endpoint') },
                  { title: t('webhooks.monitor.store') },
                  { title: t('webhooks.monitor.state') },
                ]}
              >
                {subscriptions.map((subscription, index) => (
                  <IndexTable.Row id={subscription.id} key={subscription.id} position={index}>
                    <IndexTable.Cell>
                      <Text as="span" fontWeight="medium">
                        {subscription.eventType}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="span" tone="subdued" variant="bodySm" breakWord>
                        {subscription.url}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {subscription.storeId}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <BlockStack gap="50">
                        <Badge tone={subscription.status === 'active' ? 'success' : 'critical'}>
                          {t(`webhooks.status.${subscription.status}`)}
                        </Badge>
                        {subscription.consecutiveFailures > 0 ? (
                          <Text as="span" tone="critical" variant="bodyXs">
                            {subscription.consecutiveFailures} in a row failed
                          </Text>
                        ) : null}
                        {subscription.disabledReason ? (
                          <Text as="span" tone="subdued" variant="bodyXs">
                            {subscription.disabledReason}
                          </Text>
                        ) : null}
                      </BlockStack>
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            </Card>
          </BlockStack>
        )}

        {subscriptions.length > 0 ? (
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Recent deliveries
            </Text>

            {deliveries.length === 0 ? (
              <Card>
                <Text as="p" tone="subdued">
                  Nothing has been delivered yet. These endpoints are registered and waiting for
                  one of their topics to happen.
                </Text>
              </Card>
            ) : (
              <Card padding="0">
                <IndexTable
                  resourceName={{ singular: 'delivery', plural: 'deliveries' }}
                  itemCount={deliveries.length}
                  headings={[
                    { title: t('webhooks.monitor.topic') },
                    { title: t('webhooks.monitor.outcome') },
                    { title: t('webhooks.monitor.attempts') },
                    { title: t('webhooks.monitor.when') },
                  ]}
                >
                  {deliveries.map((delivery, index) => (
                    <IndexTable.Row id={delivery.id} key={delivery.id} position={index}>
                      <IndexTable.Cell>
                        <Text as="span" fontWeight="medium">
                          {delivery.eventType}
                        </Text>
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        <BlockStack gap="50">
                          <Badge tone={delivery.status === 'delivered' ? 'success' : 'critical'}>
                            {t(`webhooks.deliveries.status.${delivery.status}`)}
                          </Badge>
                          {delivery.responseStatus !== null ? (
                            <Text as="span" tone="subdued" variant="bodyXs">
                              responded {delivery.responseStatus}
                            </Text>
                          ) : null}
                          {delivery.error ? (
                            <Text as="span" tone="critical" variant="bodyXs">
                              {delivery.error}
                            </Text>
                          ) : null}
                        </BlockStack>
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        <Text as="span" tone="subdued" variant="bodySm">
                          {delivery.attempts}
                        </Text>
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        {/**
                          * Delivered time when it landed, next attempt when it
                          * has not. The record does not keep when the event was
                          * queued, and inventing one would put a retry time
                          * where a merchant reads "this happened at".
                          */}
                        <Text as="span" tone="subdued" variant="bodySm">
                          {delivery.deliveredAt
                            ? new Date(delivery.deliveredAt).toLocaleString()
                            : delivery.nextAttemptAt
                              ? `retrying ${new Date(delivery.nextAttemptAt).toLocaleString()}`
                              : 'not delivered'}
                        </Text>
                      </IndexTable.Cell>
                    </IndexTable.Row>
                  ))}
                </IndexTable>
              </Card>
            )}
          </BlockStack>
        ) : null}
      </BlockStack>
    </Page>
  );
}
