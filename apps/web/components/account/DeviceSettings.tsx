'use client';

/**
 * Web · components/account/DeviceSettings.tsx
 * Where somebody is signed in, and signing out of any of those places.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Badge, Banner, Button, Modal, SettingsCard, SettingsRow, SettingsRows, Text, useTranslate,
} from '@deservefirst/ui';

import { signOutDevice, signOutOtherDevices, type DeviceDto, type SecurityResult } from '../../app/actions/account-security';
import { useReaderTime } from '../../lib/reader-time';
import { useFormWork } from '../platform/use-form-work';

export function DeviceSettings({ devices, onRead }: {
  /** The answer as it came: a list, or why there is none. */
  readonly devices: SecurityResult<readonly DeviceDto[]>;
  /** Reads the list again. */
  onRead(): void;
}) {
  const t = useTranslate();
  const writeTime = useReaderTime();
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<SecurityResult | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));

  const list = devices.data ?? [];
  const others = list.filter((device) => !device.current);
  const nameOf = ({ browser, system }: DeviceDto) =>
    browser && system
      ? t('security.device.on', { browser, system })
      : (browser ?? system ?? t('security.device.unknown'));

  const seenOn = ({ lastSeenAt }: DeviceDto) => {
    const date = writeTime(lastSeenAt);
    return date ? t('security.device.seen', { date }) : undefined;
  };

  const act = (work: () => Promise<SecurityResult>, said: string) =>
    run(async () => {
      setRefused(null);
      setDone(null);
      const result = await work().finally(() => setAsking(false));
      if (result.ok) setDone(said);
      else setRefused(result);
      // A refusal here is most often "already gone": the list says what is left.
      onRead();
    });

  return (
    <SettingsCard
      title={t('security.devices')}
      description={t('security.devices.help')}
      actions={
        others.length > 0 ? (
          <Button disabled={pending} onClick={() => setAsking(true)}>{t('security.devices.others')}</Button>
        ) : undefined
      }
    >
      {refused?.error ? <div role="alert"><Banner tone="critical">{t(refused.error, refused.params)}</Banner></div> : null}
      {done ? <Banner tone="success" onDismiss={() => setDone(null)}>{done}</Banner> : null}
      {devices.ok ? (
        <SettingsRows>
          {list.map((device) => (
            <SettingsRow
              key={device.id}
              name={nameOf(device)}
              line={
                device.current
                  ? t('security.device.now')
                  : seenOn(device)
              }
              end={
                device.current ? (
                  <Badge tone="success">{t('security.device.this')}</Badge>
                ) : (
                  <Button
                    size="slim"
                    disabled={pending}
                    accessibilityLabel={t('staff.actionFor', { action: t('auth.logOut'), name: nameOf(device) })}
                    onClick={() => act(() => signOutDevice(device.id), t('security.device.ended', { name: nameOf(device) }))}
                  >
                    {t('auth.logOut')}
                  </Button>
                )
              }
            />
          ))}
        </SettingsRows>
      ) : (
        <Banner tone="warning" action={{ content: t('platform.retry'), onAction: onRead }}>
          {t(devices.error ?? 'error.unknown', devices.params)}
        </Banner>
      )}
      <Modal
        open={asking}
        title={t('security.devices.others.title')}
        onClose={() => setAsking(false)}
        primaryAction={{
          content: t('security.devices.others'),
          loading: pending,
          disabled: pending,
          onAction: () => act(signOutOtherDevices, t('security.devices.others.done')),
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(false) }}
      >
        <Text as="p">{t('security.devices.others.body')}</Text>
      </Modal>
    </SettingsCard>
  );
}
