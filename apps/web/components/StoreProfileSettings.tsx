'use client';

/**
 * Web · components/StoreProfileSettings.tsx
 * General: how customers reach the store and where the business is, each a row
 * that opens, and the defaults its dates and amounts are written in.
 *
 * The contact details have a page of their own, the address a dialog. Whichever
 * it is, only what was changed is sent, so a value somebody else changed
 * meanwhile, in a field nobody touched here, is left alone.
 * Layer: web.
 */

import { useState, type ReactNode } from 'react';

import { settingsPaths } from '@deservefirst/contracts';

import {
  Badge, Banner, BlockStack, Button, ContextualSaveBar, InlineGrid, Modal, Select, SettingsCard, SettingsRow, SettingsRows, Text, TextField, toast, useTranslate,
} from '@deservefirst/ui';

import { saveStoreIdentity, type StoreIdentityPatch } from '../app/actions/store-identity';
import { askStoreEmail } from '../app/actions/store-email';
import type { StaffResult } from '../app/actions/staff';
import type { NotificationsDto, StoreAddressDto, StoreProfileDto } from '../lib/types';
import { useRefusalText } from './content/SaveFrame';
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

/** One form over the store's record: what is typed, what is saved, and the save. */
function useProfileForm(handle: string, profile: StoreProfileDto, canManage: boolean) {
  const t = useTranslate();
  const [saved, setSaved] = useState(() => draftOf(profile));
  const [draft, setDraft] = useState(saved);
  const [refused, setRefused] = useState<StaffResult | null>(null);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));

  const patch = patchOf(draft, saved);
  const dirty = Object.keys(patch).length > 0;
  useUnsavedChanges(dirty);

  return {
    saved,
    dirty,
    pending,
    save: (after?: (stored: Draft) => void) => {
      if (!dirty || pending) return;
      run(async () => {
        setRefused(null);
        const result = await saveStoreIdentity(handle, patch);
        if (!result.ok || !result.data) {
          setRefused(result);
          return;
        }
        const stored = draftOf(result.data);
        setSaved(stored);
        setDraft(stored);
        toast(t('state.saved'));
        after?.(stored);
      });
    },
    discard: () => {
      setDraft(saved);
      setRefused(null);
    },
    problem: refused?.error ? (
      <div role="alert">
        <Banner tone="critical" title={t('settings.general.saveFailed')}>{t(refused.error, refused.params)}</Banner>
      </div>
    ) : null,
    field: (key: Field) => ({
      value: draft[key],
      disabled: !canManage || pending,
      onChange: (value: string) => setDraft((current) => ({ ...current, [key]: value })),
    }),
    place: (key: keyof StoreAddressDto) => ({
      value: draft.address[key] ?? '',
      disabled: !canManage || pending,
      onChange: (value: string) =>
        setDraft((current) => ({ ...current, address: { ...current.address, [key]: value } })),
    }),
  };
}

type ProfileForm = ReturnType<typeof useProfileForm>;

/** The bar that saves a page of these fields. */
function ProfileSaveBar({ form }: { readonly form: ProfileForm }) {
  return form.dirty ? (
    <ContextualSaveBar
      saveAction={{ onAction: () => form.save(), formId: FORM, loading: form.pending, disabled: form.pending }}
      discardAction={{ onAction: form.discard }}
    />
  ) : null;
}

/** In one line, the way an envelope is read. */
function addressLine(address: Draft['address'], countries: StoreProfileDto['choices']['countries']): string {
  const country = countries.find(({ value }) => value === address.countryCode)?.label ?? address.countryCode;
  const place = [address.city, address.province, address.postalCode].filter(Boolean).join(' ');
  return [address.line1, address.line2, place, country].filter(Boolean).join(', ');
}

export function StoreProfileSettings({ handle, profile, canManage, defaultsExtra, sells = true, onGo }: {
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
  readonly onGo?: (href: string) => void;
}) {
  const t = useTranslate();
  const form = useProfileForm(handle, profile, canManage);
  const [addressOpen, setAddressOpen] = useState(false);
  // As the last save left it; the page itself is read again a moment later.
  const [address, setAddress] = useState(form.saved.address);

  return (
    <>
      <ProfileSaveBar form={form} />
      {form.problem}
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}

      <SettingsCard title={t('settings.general.contact')}>
        <SettingsRows>
          <SettingsRow
            icon="general"
            href={settingsPaths.storeContactDetails(handle)}
            onGo={onGo}
            name={profile.name}
            line={[
              profile.contactEmail || t('settings.general.noEmail'),
              profile.contactPhone || t('settings.general.noPhone'),
            ].join(' · ')}
          />
          <SettingsRow
            icon="locations"
            onPress={() => setAddressOpen(true)}
            name={t('settings.general.address')}
            line={addressLine(address, profile.choices.countries) || t('settings.general.notSet')}
          />
        </SettingsRows>
      </SettingsCard>
      {addressOpen ? (
        <AddressDialog
          handle={handle}
          profile={{ ...profile, address }}
          canManage={canManage}
          onSaved={setAddress}
          onClose={() => setAddressOpen(false)}
        />
      ) : null}

      <SettingsCard title={t('settings.general.defaults')}>
        <form
          id={FORM}
          noValidate
          style={{ display: 'grid', gap: 16 }}
          onSubmit={(event) => { event.preventDefault(); form.save(); }}
        >
          {sells ? (
            <Select
              label={t('settings.general.currency')}
              options={[...profile.choices.currencies]}
              // Said plainly: it converts nothing, it changes what every stored amount means.
              helpText={t('settings.general.currency.help')}
              {...form.field('baseCurrency')}
            />
          ) : null}
          <TimeZoneField
            label={t('settings.general.timezone')}
            zones={profile.choices.timeZones}
            helpText={t('settings.general.timezone.help')}
            {...form.field('timeZone')}
          />
        </form>
      </SettingsCard>
      {/* Under the same heading: they are store defaults too, and save by themselves. */}
      {defaultsExtra ? <SettingsCard>{defaultsExtra}</SettingsCard> : null}
    </>
  );
}

/** The page behind the first row: the name, the email and the phone. */
export function StoreContactDetails({ handle, profile, canManage }: {
  readonly handle: string;
  readonly profile: StoreProfileDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const form = useProfileForm(handle, profile, canManage);
  return (
    <>
      <ProfileSaveBar form={form} />
      {form.problem}
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <form
        id={FORM}
        noValidate
        style={{ display: 'grid', gap: 'inherit' }}
        onSubmit={(event) => { event.preventDefault(); form.save(); }}
      >
        <SettingsCard title={t('settings.general.name')}>
          <TextField label={t('settings.general.name')} autoComplete="off" helpText={t('settings.general.name.help')} {...form.field('name')} />
        </SettingsCard>
        <SettingsCard title={t('settings.general.contact')}>
          <TextField label={t('settings.general.email')} type="email" autoComplete="off" helpText={t('settings.general.email.help')} {...form.field('contactEmail')} />
          <TextField label={t('settings.general.phone')} type="tel" autoComplete="off" {...form.field('contactPhone')} />
        </SettingsCard>
      </form>
    </>
  );
}

/** Where the store is written to: the first thing on the page of its emails. */
export function StoreEmail({ handle, profile, canManage, main }: {
  readonly handle: string;
  readonly profile: StoreProfileDto;
  readonly canManage: boolean;
  /** Who gets the store's emails first, as last read, and whether that address was confirmed. */
  readonly main: NotificationsDto['mainRecipient'];
}) {
  const t = useTranslate();
  const form = useProfileForm(handle, profile, canManage);
  return (
    <>
      <ProfileSaveBar form={form} />
      {form.problem}
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <form
        id={FORM}
        noValidate
        style={{ display: 'grid', gap: 'inherit' }}
        onSubmit={(event) => { event.preventDefault(); form.save(); }}
      >
        <SettingsCard title={t('notifications.email')} description={t('notifications.email.help')}>
          <TextField label={t('settings.general.email')} labelHidden type="email" autoComplete="off" helpText={t('notifications.email.empty')} {...form.field('contactEmail')} />
          {/* Only about the address that is saved, once it has been read back. */}
          {main?.from === 'store' && !form.dirty && main.email === form.saved.contactEmail ? (
            <StoreEmailState key={main.email} handle={handle} confirmed={main.confirmed} canManage={canManage} />
          ) : null}
        </SettingsCard>
      </form>
    </>
  );
}

/** Until the address is confirmed, the emails sent there have the platform's words. */
function StoreEmailState({ handle, confirmed, canManage }: {
  readonly handle: string;
  readonly confirmed: boolean;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const say = useRefusalText();
  const [sent, setSent] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [pending, run] = useFormWork(setRefused);
  if (confirmed) return <div><Badge tone="success">{t('notifications.email.confirmed')}</Badge></div>;
  const ask = () =>
    run(async () => {
      setRefused(null);
      const result = await askStoreEmail(handle);
      setSent(result.ok);
      if (!result.ok) setRefused(say(result));
    });
  return (
    <BlockStack gap="200">
      <div><Badge tone="attention">{t('notifications.unconfirmed')}</Badge></div>
      <Text as="p" tone="subdued">{t('notifications.email.unconfirmed')}</Text>
      {canManage ? <div><Button size="slim" loading={pending} onClick={ask}>{t(sent ? 'notifications.email.again' : 'notifications.email.confirm')}</Button></div> : null}
      <div role="status">{sent ? <Text as="p">{t('notifications.email.sent')}</Text> : null}</div>
      {refused ? <div role="alert"><Banner tone="critical">{refused}</Banner></div> : null}
    </BlockStack>
  );
}

function AddressDialog({ handle, profile, canManage, onSaved, onClose }: {
  readonly handle: string;
  readonly profile: StoreProfileDto;
  readonly canManage: boolean;
  readonly onSaved: (address: Draft['address']) => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const form = useProfileForm(handle, profile, canManage);
  const save = () => form.save((stored) => {
    // The row behind the dialog shows what is stored now.
    onSaved(stored.address);
    onClose();
  });
  const { place } = form;
  return (
    <Modal
      open
      holdsWork={form.dirty}
      title={t('settings.general.address')}
      onClose={onClose}
      primaryAction={canManage ? { content: t('settings.general.save'), loading: form.pending, disabled: form.pending || !form.dirty, onAction: save } : undefined}
      secondaryAction={{ content: t(canManage ? 'cms.cancel' : 'kit.close'), disabled: form.pending, onAction: onClose }}
    >
      <form noValidate style={{ display: 'grid', gap: 16 }} onSubmit={(event) => { event.preventDefault(); save(); }}>
        {form.problem}
        <Text as="p" tone="subdued">{t('settings.general.address.help')}</Text>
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
        <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
          <TextField label={t('settings.general.address.city')} autoComplete="off" {...place('city')} />
          <TextField label={t('settings.general.address.region')} autoComplete="off" {...place('province')} />
          <TextField label={t('settings.general.address.postalCode')} autoComplete="off" {...place('postalCode')} />
        </InlineGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
