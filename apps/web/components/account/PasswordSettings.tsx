'use client';

/**
 * Web · components/account/PasswordSettings.tsx
 * Changing one's own password while signed in.
 *
 * A refusal keeps what was typed: only one of the two is wrong, and the answer
 * says which. Both are gone once the new one counts.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Banner, BlockStack, Button, InlineStack, Link, PasswordStrength, SettingsCard, SettingsRow, SettingsRows, TextField,
  useTranslate,
} from '@deservefirst/ui';

import { changePassword } from '../../app/actions/account-password';
import type { StaffResult } from '../../app/actions/staff';
import { useFormWork } from '../platform/use-form-work';

export function PasswordSettings({ onChanged }: {
  /** The other devices were signed out, so a list of them is out of date. */
  onChanged(): void;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [refused, setRefused] = useState<StaffResult | null>(null);
  const [revoked, setRevoked] = useState<number | null>(null);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));

  const close = () => {
    setOpen(false);
    setCurrent('');
    setNext('');
    setRefused(null);
  };
  const save = () =>
    run(async () => {
      setRefused(null);
      const result = await changePassword(current, next);
      if (!result.ok) return setRefused(result);
      close();
      setRevoked(result.revoked ?? 0);
      onChanged();
    });

  const said = refused?.error ? t(refused.error, refused.params) : undefined;
  const aboutNew = refused?.error?.startsWith('password.error.');
  const aboutOld = refused?.error === 'security.error.password';

  return (
    <SettingsCard title={t('auth.field.password')} description={t('security.password.help')}>
      {revoked === null ? null : (
        <Banner tone="success" onDismiss={() => setRevoked(null)}>
          {t(revoked === 0 ? 'security.password.changed' : 'security.password.changed.others')}
        </Banner>
      )}
      {open ? (
        <BlockStack form gap="300">
          {said && !aboutNew && !aboutOld ? (
            <div role="alert">
              <Banner tone="critical">
                {said}
                {refused?.error === 'security.error.noPassword' ? (
                  <> <Link url="/forgot-password">{t('security.password.set')}</Link></>
                ) : null}
              </Banner>
            </div>
          ) : null}
          <TextField
            label={t('security.password.current')}
            type="password"
            autoComplete="current-password"
            value={current}
            error={aboutOld ? said : undefined}
            disabled={pending}
            onChange={setCurrent}
          />
          <TextField
            label={t('security.password.new')}
            type="password"
            autoComplete="new-password"
            value={next}
            error={aboutNew ? said : undefined}
            disabled={pending}
            onChange={setNext}
          />
          {next === '' ? null : <PasswordStrength value={next} />}
          <InlineStack gap="200">
            <Button submit variant="primary" loading={pending} disabled={pending || current === '' || next === ''} onClick={save}>
              {t('security.password.change')}
            </Button>
            <Button disabled={pending} onClick={close}>{t('twoStep.cancel')}</Button>
          </InlineStack>
        </BlockStack>
      ) : (
        <SettingsRows>
          <SettingsRow
            name={t('auth.field.password')}
            line="••••••••"
            end={
              <Button onClick={() => { setRevoked(null); setOpen(true); }}>{t('security.password.change')}</Button>
            }
          />
        </SettingsRows>
      )}
    </SettingsCard>
  );
}
