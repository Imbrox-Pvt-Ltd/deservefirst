'use client';

/**
 * Web · components/StoreProfileSettings.tsx
 * The store's own identity: what it is called, who customers reply to, and the
 * defaults every other number on the platform is expressed in.
 *
 * These six fields existed on the General screen before this and none of them
 * could be saved. They were declared in a constant in the settings component
 * and posted to the layered-settings endpoint, which refused each one with
 * "No module declares a setting called …" — a 422 the screen never surfaced, so
 * the form simply appeared to do nothing. They are store RECORD columns and now
 * go to the endpoint that owns them.
 *
 * Two cards, saved separately, because they answer different questions and a
 * merchant fixing a typo in a phone number should not be made to think about
 * their base currency.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Checkbox,
  InlineStack,
  Select,
  SettingsCard,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useState, type ReactNode } from 'react';

import { saveStoreProfile } from '../app/actions/store-profile';
import type { StoreAddressDto, StoreProfileDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface StoreProfileSettingsProps {
  readonly handle: string;
  readonly profile: StoreProfileDto;
  /** False when this seat may read settings but not change them. */
  readonly canManage: boolean;
  /**
   * Module-contributed fields that belong in "Store defaults".
   *
   * Rendered INSIDE this card rather than beside it. The catalog module's
   * default weight unit is a store default in exactly the sense the store's own
   * time zone is, and two cards with the same heading — which is what happened
   * first — reads as a rendering bug rather than as two owners.
   */
  readonly defaultsExtra?: ReactNode;
}

export function StoreProfileSettings({
  handle,
  profile: initial,
  canManage,
  defaultsExtra,
}: StoreProfileSettingsProps) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [address, setAddress] = useState<StoreAddressDto>(initial.address);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const t = useTranslate();
  const [pending, startTransition] = useFormWork(setError);

  const set = (key: keyof StoreProfileDto, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));

  /**
   * What the store now holds, and only the saved card's own fields with it.
   * The other cards may hold typing that nobody has saved yet.
   */
  const adopt = (stored: StoreProfileDto, keys: readonly (keyof StoreProfileDto)[]) => {
    setSaved(stored);
    setDraft((current) => ({
      ...current,
      ...Object.fromEntries(keys.map((key) => [key, stored[key]])),
    }));
    setNote(t('state.saved'));
  };

  const dirty = (keys: readonly (keyof StoreProfileDto)[]) =>
    keys.some((key) => (draft[key] ?? '') !== (saved[key] ?? ''));

  const save = (keys: readonly (keyof StoreProfileDto)[]) =>
    startTransition(async () => {
      setError(null);
      setNote(null);

      // Only the card's own fields. Posting the whole object would let a stale
      // value from the other card overwrite a change somebody just made there.
      const patch: Record<string, string | null> = {};
      for (const key of keys) {
        const value = draft[key];
        patch[key] = typeof value === 'string' && value.trim() === '' ? null : ((value ?? null) as string | null);
      }

      const result = await saveStoreProfile(handle, patch);
      if (!result.ok || !result.data) {
        setError(result.error ?? t('settings.general.saveFailed'));
        return;
      }
      adopt(result.data, keys);
    });

  const value = (key: keyof StoreProfileDto) => (draft[key] ?? '') as string;

  const addressValue = (key: keyof StoreAddressDto) => address[key] ?? '';
  const setAddressPart = (key: keyof StoreAddressDto, next: string) =>
    setAddress((current) => ({ ...current, [key]: next }));
  const addressDirty = (Object.keys(address) as (keyof StoreAddressDto)[]).some(
    (key) => (address[key] ?? '') !== (saved.address[key] ?? ''),
  );

  const saveAddress = () =>
    startTransition(async () => {
      setError(null);
      setNote(null);

      // Sent whole: an address is one thing, and the parts a merchant cleared
      // must reach the API as nulls rather than as absences.
      const patch: Record<string, string | null> = {};
      for (const key of Object.keys(address) as (keyof StoreAddressDto)[]) {
        const part = address[key];
        patch[key] = part === null || part.trim() === '' ? null : part.trim();
      }

      const result = await saveStoreProfile(handle, { address: patch });
      if (!result.ok || !result.data) {
        setError(result.error ?? t('settings.general.addressSaveFailed'));
        return;
      }
      adopt(result.data, []);
      setAddress(result.data.address);
    });

  /**
   * The languages this store publishes in (**B51-004**).
   *
   * Held as a list rather than a per-locale flag map, because that is what the
   * endpoint takes and what the store row holds — a map would need converting
   * in both directions, and the conversion is where an order gets lost.
   */
  const [locales, setLocales] = useState<readonly string[]>(initial.locales);

  const localesDirty =
    [...locales].sort().join(',') !== [...saved.locales].sort().join(',');

  const toggleLocale = (locale: string, on: boolean) =>
    setLocales((current) =>
      on ? [...current, locale] : current.filter((entry) => entry !== locale),
    );

  const saveLocales = () =>
    startTransition(async () => {
      setError(null);
      setNote(null);

      const result = await saveStoreProfile(handle, { locales: [...locales] });
      if (!result.ok || !result.data) {
        setError(result.error ?? t('settings.general.saveFailed'));
        return;
      }
      adopt(result.data, []);
      // From the response: the API folds the default language in and orders the
      // list, so what the card shows next is what the store actually publishes.
      setLocales(result.data.locales);
    });

  const DETAILS = ['name', 'contactEmail', 'contactPhone'] as const;
  const DEFAULTS = ['timeZone', 'defaultLocale', 'baseCurrency'] as const;

  useUnsavedChanges(dirty(DETAILS) || dirty(DEFAULTS) || addressDirty || localesDirty);

  return (
    <>
      {error ? (
        <Banner tone="critical" title={t('settings.general.saveFailed')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      <SettingsCard title={t('settings.general.details')}>
        <BlockStack gap="300">
          <TextField
            label={t('settings.general.name')}
            value={value('name')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => set('name', next)}
            helpText={t('settings.general.name.help')}
          />
          <TextField
            label={t('settings.general.email')}
            value={value('contactEmail')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => set('contactEmail', next)}
            helpText={t('settings.general.email.help')}
          />
          <TextField
            label={t('settings.general.phone')}
            value={value('contactPhone')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => set('contactPhone', next)}
          />
          {canManage ? (
            <InlineStack gap="200" blockAlign="center">
              <Button
                variant="primary"
                loading={pending}
                disabled={!dirty(DETAILS)}
                onClick={() => save(DETAILS)}
              >
                {t('settings.general.save')}
              </Button>
              {note && !dirty(DETAILS) ? <Badge tone="success">{note}</Badge> : null}
            </InlineStack>
          ) : (
            <Text as="p" tone="subdued" variant="bodySm">
              Your seat can see these but not change them.
            </Text>
          )}
        </BlockStack>
      </SettingsCard>

      <SettingsCard title={t('settings.general.defaults')}>
        <BlockStack gap="300">
          <Select
            label={t('settings.general.timezone')}
            options={initial.choices.timeZones as { label: string; value: string }[]}
            value={value('timeZone')}
            disabled={!canManage || pending}
            onChange={(next: string) => set('timeZone', next)}
            helpText={t('settings.general.timezone.help')}
          />
          <Select
            label={t('settings.general.language')}
            options={initial.choices.locales as { label: string; value: string }[]}
            value={value('defaultLocale')}
            disabled={!canManage || pending}
            onChange={(next: string) => set('defaultLocale', next)}
          />
          <Select
            label={t('settings.general.currency')}
            options={initial.choices.currencies as { label: string; value: string }[]}
            value={value('baseCurrency')}
            disabled={!canManage || pending}
            onChange={(next: string) => set('baseCurrency', next)}
            /**
             * Said plainly, because it is the one field here that can do damage.
             * Changing the base currency does not convert anything — it changes
             * what every stored amount MEANS.
             */
            helpText={t('settings.general.currency.help')}
          />
          {canManage ? (
            <InlineStack gap="200" blockAlign="center">
              <Button
                variant="primary"
                loading={pending}
                disabled={!dirty(DEFAULTS)}
                onClick={() => save(DEFAULTS)}
              >
                {t('settings.general.save')}
              </Button>
              {note && !dirty(DEFAULTS) ? <Badge tone="success">{note}</Badge> : null}
            </InlineStack>
          ) : null}

          {/* Whatever modules contribute to this same group. Each saves on
              change through the settings endpoint, so they sit below the
              store's own fields rather than under this card's Save. */}
          {defaultsExtra}
        </BlockStack>
      </SettingsCard>

      {/**
        * Every language this store publishes in (**B51-004**).
        *
        * Its own card and its own save, because it is the answer to a different
        * question from "what is this store's default language" — and because
        * the product Translations panel had nowhere to get its list from. It
        * offered two hardcoded locales that belonged to no store.
        *
        * The default is shown checked and locked rather than hidden: a merchant
        * looking for "do we publish in English" should see the answer, and a
        * list they could uncheck the default from would leave a storefront with
        * no language it is allowed to render in.
        */}
      <SettingsCard title={t('settings.general.languages')}>
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('settings.general.languages.help')}
          </Text>

          {languageChoices(initial).map((choice) => (
            <Checkbox
              key={choice.value}
              label={
                choice.value === saved.defaultLocale
                  ? `${choice.label} · ${t('settings.general.languages.default')}`
                  : choice.label
              }
              checked={locales.includes(choice.value)}
              disabled={!canManage || pending || choice.value === saved.defaultLocale}
              onChange={(next: boolean) => toggleLocale(choice.value, next)}
            />
          ))}

          {canManage ? (
            <InlineStack gap="200" blockAlign="center">
              <Button
                variant="primary"
                loading={pending}
                disabled={!localesDirty}
                onClick={saveLocales}
              >
                {t('settings.general.save')}
              </Button>
              {note && !localesDirty ? <Badge tone="success">{note}</Badge> : null}
            </InlineStack>
          ) : null}
        </BlockStack>
      </SettingsCard>

      {/**
        * Where the business is.
        *
        * Its own card and its own save, like the two above. The reference
        * reaches this through a chevron row into a sub-screen; here it is
        * inline, which is the same fields in one fewer click and is noted as a
        * navigation difference rather than dressed up as one.
        */}
      <SettingsCard title={t('settings.general.address')}>
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('settings.general.address.help')}
          </Text>

          <TextField
            label={t('settings.general.address.line1')}
            value={addressValue('line1')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => setAddressPart('line1', next)}
          />
          <TextField
            label={t('settings.general.address.line2')}
            value={addressValue('line2')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => setAddressPart('line2', next)}
          />
          <TextField
            label={t('settings.general.address.city')}
            value={addressValue('city')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => setAddressPart('city', next)}
          />
          <TextField
            label={t('settings.general.address.region')}
            value={addressValue('province')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => setAddressPart('province', next)}
          />
          <TextField
            label={t('settings.general.address.postalCode')}
            value={addressValue('postalCode')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => setAddressPart('postalCode', next)}
          />
          <Select
            label={t('settings.general.address.country')}
            options={[
              // The empty choice is real: a store may not have said yet, and
              // defaulting to whichever country sorts first would put an
              // answer in their mouth.
              { label: t('settings.general.notSet'), value: '' },
              ...(initial.choices.countries as { label: string; value: string }[]),
            ]}
            value={addressValue('countryCode')}
            disabled={!canManage || pending}
            onChange={(next: string) => setAddressPart('countryCode', next)}
            helpText={t('settings.general.address.country.help')}
          />

          {canManage ? (
            <InlineStack gap="200" blockAlign="center">
              <Button
                variant="primary"
                loading={pending}
                disabled={!addressDirty}
                onClick={saveAddress}
              >
                {t('settings.general.save')}
              </Button>
              {note && !addressDirty ? <Badge tone="success">{note}</Badge> : null}
            </InlineStack>
          ) : null}
        </BlockStack>
      </SettingsCard>
    </>
  );
}

/**
 * The languages to offer, including one this install no longer lists
 * (**B52-003**).
 *
 * A store whose default language predates the closed list — the demo store's
 * bare `en` — would otherwise see a card with nothing checked and no sign of
 * the language it actually publishes in. It is shown, locked, and named by the
 * runtime rather than by a table this file would have to keep true.
 */
function languageChoices(profile: StoreProfileDto): { label: string; value: string }[] {
  const offered = profile.choices.locales as { label: string; value: string }[];
  if (offered.some((choice) => choice.value === profile.defaultLocale)) return offered;

  let label = profile.defaultLocale;
  try {
    label = new Intl.DisplayNames(undefined, { type: 'language' }).of(profile.defaultLocale) ?? label;
  } catch {
    // The tag itself is a truthful label; a store that cannot be named is not a
    // reason to fail the card.
  }

  return [{ label, value: profile.defaultLocale }, ...offered];
}
