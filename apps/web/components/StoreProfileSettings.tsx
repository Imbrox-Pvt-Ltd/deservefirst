'use client';

/**
 * Web · components/StoreProfileSettings.tsx
 * General: what the store is called, how customers reach it, where the business
 * is, and the defaults its dates and amounts are written in.
 *
 * One save bar for the page. Only what was changed is sent, so a value somebody
 * else changed meanwhile, in a field nobody touched here, is left alone.
 * Layer: web.
 */

import { useState, type ReactNode } from 'react';

import {
  Banner, ContextualSaveBar, InlineGrid, Select, SettingsCard, TextField, useTranslate,
} from '@deservefirst/ui';

import { saveStoreIdentity, type StoreIdentityPatch } from '../app/actions/store-identity';
import type { StaffResult } from '../app/actions/staff';
import type { StoreAddressDto, StoreProfileDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { TimeZoneField } from './TimeZoneField';

const FIELDS = ['name', 'contactEmail', 'contactPhone', 'timeZone', 'baseCurrency'] as const;
const FORM = 'store-profile';
type Field = (typeof FIELDS)[number];
type Draft = Record<Field, string> & { readonly address: Record<keyof StoreAddressDto, string> };

const draftOf = (profile: StoreProfileDto): Draft => ({
  name: profile.name,
  contactEmail: profile.contactEmail ?? '',
  contactPhone: profile.contactPhone ?? '',
  timeZone: profile.timeZone,
  baseCurrency: profile.baseCurrency,
  address: Object.fromEntries(
    Object.entries(profile.address).map(([key, value]) => [key, value ?? '']),
  ) as Draft['address'],
});

/** Emptied is null; an address is one thing and goes whole. */
function patchOf(draft: Draft, saved: Draft): StoreIdentityPatch {
  const written = (value: string) => (value.trim() === '' ? null : value.trim());
  const address = Object.entries(draft.address) as [keyof StoreAddressDto, string][];
  return {
    ...Object.fromEntries(FIELDS.filter((key) => draft[key] !== saved[key]).map((key) => [key, written(draft[key])])),
    ...(address.some(([key, value]) => value !== saved.address[key])
      ? { address: Object.fromEntries(address.map(([key, value]) => [key, written(value)])) as unknown as StoreAddressDto }
      : {}),
  };
}

export function StoreProfileSettings({ handle, profile, canManage, defaultsExtra, sells = true }: {
  readonly handle: string;
  readonly profile: StoreProfileDto;
  /** False when this seat may read settings but not change them. */
  readonly canManage: boolean;
  /**
   * Module-contributed defaults, the weight unit say. Each saves by itself, so
   * they stand outside the form and its save bar.
   */
  readonly defaultsExtra?: ReactNode;
  /** False when the store has no catalog, so no amount for a currency to mean. */
  readonly sells?: boolean;
}) {
  const t = useTranslate();
  const [saved, setSaved] = useState(() => draftOf(profile));
  const [draft, setDraft] = useState(saved);
  const [refused, setRefused] = useState<StaffResult | null>(null);
  const [done, setDone] = useState(false);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));

  const patch = patchOf(draft, saved);
  const dirty = Object.keys(patch).length > 0;
  useUnsavedChanges(dirty);

  const save = () => {
    if (!dirty || pending) return;
    run(async () => {
      setRefused(null);
      setDone(false);
      const result = await saveStoreIdentity(handle, patch);
      if (!result.ok || !result.data) {
        setRefused(result);
        return;
      }
      const stored = draftOf(result.data);
      setSaved(stored);
      setDraft(stored);
      setDone(true);
    });
  };

  const field = (key: Field) => ({
    value: draft[key],
    disabled: !canManage || pending,
    onChange: (value: string) => setDraft((current) => ({ ...current, [key]: value })),
  });
  const place = (key: keyof StoreAddressDto) => ({
    value: draft.address[key] ?? '',
    disabled: !canManage || pending,
    onChange: (value: string) =>
      setDraft((current) => ({ ...current, address: { ...current.address, [key]: value } })),
  });

  return (
    <>
      {dirty ? (
        <div style={{ position: 'sticky', insetBlockStart: 0, zIndex: 30 }}>
          <ContextualSaveBar
            saveAction={{ onAction: save, formId: FORM, loading: pending, disabled: pending }}
            discardAction={{ onAction: () => { setDraft(saved); setRefused(null); } }}
          />
        </div>
      ) : null}
      {refused?.error ? (
        <div role="alert">
          <Banner tone="critical" title={t('settings.general.saveFailed')}>{t(refused.error, refused.params)}</Banner>
        </div>
      ) : null}
      {done && !dirty ? <Banner tone="success" onDismiss={() => setDone(false)}>{t('state.saved')}</Banner> : null}
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}

      <form
        id={FORM}
        noValidate
        style={{ display: 'grid', gap: 'inherit' }}
        onSubmit={(event) => { event.preventDefault(); save(); }}
      >
      <SettingsCard title={t('settings.general.details')}>
        <TextField label={t('settings.general.name')} autoComplete="off" helpText={t('settings.general.name.help')} {...field('name')} />
        <TextField label={t('settings.general.email')} type="email" autoComplete="off" helpText={t('settings.general.email.help')} {...field('contactEmail')} />
        <TextField label={t('settings.general.phone')} type="tel" autoComplete="off" {...field('contactPhone')} />
      </SettingsCard>

      <SettingsCard title={t('settings.general.address')} description={t('settings.general.address.help')}>
        <Select
          label={t('settings.general.address.country')}
          options={[
            // The empty choice is real: a store may not have said yet, and the
            // first country in the alphabet is not an answer it gave.
            { label: t('settings.general.notSet'), value: '' },
            ...profile.choices.countries,
          ]}
          helpText={t('settings.general.address.country.help')}
          {...place('countryCode')}
        />
        <TextField label={t('settings.general.address.line1')} autoComplete="off" {...place('line1')} />
        <TextField label={t('settings.general.address.line2')} autoComplete="off" {...place('line2')} />
        <InlineGrid columns={3} gap="300">
          <TextField label={t('settings.general.address.city')} autoComplete="off" {...place('city')} />
          <TextField label={t('settings.general.address.region')} autoComplete="off" {...place('province')} />
          <TextField label={t('settings.general.address.postalCode')} autoComplete="off" {...place('postalCode')} />
        </InlineGrid>
      </SettingsCard>

      <SettingsCard title={t('settings.general.defaults')}>
        {sells ? (
          <Select
            label={t('settings.general.currency')}
            options={[...profile.choices.currencies]}
            // Said plainly: it converts nothing, it changes what every stored amount means.
            helpText={t('settings.general.currency.help')}
            {...field('baseCurrency')}
          />
        ) : null}
        <TimeZoneField
          label={t('settings.general.timezone')}
          zones={profile.choices.timeZones}
          helpText={t('settings.general.timezone.help')}
          {...field('timeZone')}
        />
      </SettingsCard>
      </form>
      {defaultsExtra ? <SettingsCard title={t('settings.group.store-defaults.more')}>{defaultsExtra}</SettingsCard> : null}
    </>
  );
}
