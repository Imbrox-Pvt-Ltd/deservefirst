'use client';

/**
 * Web · components/NotificationSettings.tsx
 * What a store hears about, and where: its email first, its webhooks after.
 *
 * The section used to open on webhooks alone, which are for whoever builds an
 * integration. There is no switch here because there is none in the API: the
 * card says what is sent, to whom, and where that address is changed.
 * Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { BlockStack, Link, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import { WebhookSettings, type WebhookSettingsProps } from './WebhookSettings';

export interface NotificationSettingsProps extends WebhookSettingsProps {
  /** The store's own address, null for the owner's, undefined when it could not be read. */
  readonly contactEmail?: string | null;
}

export function NotificationSettings({ contactEmail, ...webhooks }: NotificationSettingsProps) {
  const t = useTranslate();
  return (
    <BlockStack gap="400">
      <SettingsCard title={t('notifications.email.title')}>
        <BlockStack gap="300">
          <BlockStack gap="100">
            <Text as="h3" variant="headingSm">
              {t('notifications.messages')}
            </Text>
            <Text as="p" breakWord>
              {contactEmail
                ? t('notifications.messages.to', { email: contactEmail })
                : t(contactEmail === null ? 'notifications.messages.owner' : 'notifications.messages.unread')}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('notifications.messages.help')}
            </Text>
          </BlockStack>
          <Text as="p">
            <Link url={settingsPaths.general(webhooks.handle)}>{t('notifications.messages.change')}</Link>
          </Text>
        </BlockStack>
      </SettingsCard>

      <BlockStack gap="100">
        <Text as="h2" variant="headingMd">
          {t('notifications.developers')}
        </Text>
        <Text as="p" tone="subdued">
          {t('notifications.developers.help')}
        </Text>
      </BlockStack>
      <WebhookSettings {...webhooks} />
    </BlockStack>
  );
}
