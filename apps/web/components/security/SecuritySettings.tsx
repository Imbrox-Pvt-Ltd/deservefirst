'use client';

/**
 * Web · components/security/SecuritySettings.tsx
 * Whether everybody here has to sign in in two steps, and the way to the log.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Banner, BlockStack, Button, Link, Modal, SettingsCard, SettingsRow, SettingsRows, Text, toast, useTranslate,
} from '@deservefirst/ui';

import { requireSecureSignIn, type SecurityResult } from '../../app/actions/organization-security';
import { activityPath, type SecurityOverviewDto, type SecurityPlaces } from '../../lib/organization-security';
import { useFormWork } from '../platform/use-form-work';

export function SecuritySettings({ security, places, onGo }: {
  readonly security: SecurityOverviewDto;
  readonly places: SecurityPlaces;
  onGo(href: string): void;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<SecurityResult | null>(null);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));
  const { requireSecureSignIn: required, people, withSecondStep, you, canManage } = security;
  const without = people - withSecondStep;
  // The API refuses it as well. Said beforehand, with the way to put it right.
  const first = canManage && !required && you !== 'proved';

  const save = () =>
    run(async () => {
      setRefused(null);
      const result = await requireSecureSignIn(places.organizationId, !required).finally(() => setAsking(false));
      if (!result.ok) return setRefused(result);
      toast(t('state.saved'));
      router.refresh();
    });

  return (
    <BlockStack gap="600">
      {refused?.error ? (
        <div role="alert"><Banner tone="critical" title={t('state.saveFailed')}>{t(refused.error, refused.params)}</Banner></div>
      ) : null}
      <SettingsCard>
        <SettingsRows>
          <SettingsRow
            icon="privacy"
            name={t(required ? 'orgSecurity.required' : 'orgSecurity.optional')}
            line={t(required ? 'orgSecurity.required.help' : 'orgSecurity.optional.help')}
            end={
              canManage ? (
                <Button disabled={pending || first} onClick={() => setAsking(true)}>
                  {t(required ? 'orgSecurity.stop' : 'orgSecurity.require')}
                </Button>
              ) : undefined
            }
          />
        </SettingsRows>
        <Text as="p" tone="subdued">{t('orgSecurity.count', { on: withSecondStep, all: people })}</Text>
        {first ? (
          <Banner tone="info">
            <Text as="p">{t(you === 'off' ? 'orgSecurity.error.turnOnFirst' : 'orgSecurity.error.signInAgain')}</Text>
            {you === 'off' ? <Link url="/account/security">{t('orgSecurity.setUp')}</Link> : null}
          </Banner>
        ) : null}
      </SettingsCard>

      {canManage ? (
        <SettingsCard
          title={t('orgSecurity.activity')}
          description={t('orgSecurity.activity.help')}
          actions={<Button url={activityPath(places)} onClick={() => onGo(activityPath(places))}>{t('cms.view')}</Button>}
        >
          <Text as="p" tone="subdued">{t('orgSecurity.activity.kept')}</Text>
        </SettingsCard>
      ) : null}

      <Modal
        open={asking}
        title={t(required ? 'orgSecurity.stop.title' : 'orgSecurity.require.title')}
        destructive={required}
        onClose={() => setAsking(false)}
        primaryAction={{
          content: t(required ? 'orgSecurity.stop' : 'orgSecurity.require'),
          loading: pending, disabled: pending, onAction: save,
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(false) }}
      >
        <BlockStack gap="200">
          <Text as="p">{t(required ? 'orgSecurity.stop.body' : 'orgSecurity.require.body')}</Text>
          {!required && without > 0 ? (
            <Text as="p">{t(without === 1 ? 'orgSecurity.without.one' : 'orgSecurity.without.many', { count: without })}</Text>
          ) : null}
        </BlockStack>
      </Modal>
    </BlockStack>
  );
}
