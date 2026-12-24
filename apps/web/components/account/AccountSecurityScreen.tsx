'use client';

/**
 * Web · components/account/AccountSecurityScreen.tsx
 * The person's own security: password, two-step, and where they are signed in.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import { BlockStack, Page, useTranslate } from '@deservefirst/ui';

import type { DeviceDto, SecurityResult } from '../../app/actions/account-security';
import { DeviceSettings } from './DeviceSettings';
import { PasswordSettings } from './PasswordSettings';
import { TwoStepSettings } from './TwoStepSettings';

export function AccountSecurityScreen({ mfaEnabled, devices }: {
  readonly mfaEnabled: boolean;
  readonly devices: SecurityResult<readonly DeviceDto[]>;
}) {
  const t = useTranslate();
  const router = useRouter();
  const again = () => router.refresh();

  return (
    <Page title={t('page.security')} subtitle={t('page.security.sub')} narrowWidth backAction={{ content: t('account.title'), url: '/account' }}>
      <BlockStack gap="600">
        <PasswordSettings onChanged={again} />
        <TwoStepSettings enabled={mfaEnabled} />
        <DeviceSettings devices={devices} onRead={again} />
      </BlockStack>
    </Page>
  );
}
