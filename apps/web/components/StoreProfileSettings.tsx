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
  InlineStack,
  Select,
  SettingsCard,
  Text,
  TextField,
} from '@deservefirst/ui';
import { useState, useTransition, type ReactNode } from 'react';

import { saveStoreProfile } from '../app/actions/store-profile';
import type { StoreProfileDto } from '../lib/types';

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
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (key: keyof StoreProfileDto, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));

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
        setError(result.error ?? 'That did not save.');
        return;
      }
      setSaved(result.data);
      setDraft(result.data);
      setNote('Saved.');
    });

  const value = (key: keyof StoreProfileDto) => (draft[key] ?? '') as string;

  const DETAILS = ['name', 'contactEmail', 'contactPhone'] as const;
  const DEFAULTS = ['timeZone', 'defaultLocale', 'baseCurrency'] as const;

  return (
    <>
      {error ? (
        <Banner tone="critical" title="That did not save">
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      <SettingsCard title="Store details">
        <BlockStack gap="300">
          <TextField
            label="Store name"
            value={value('name')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => set('name', next)}
            helpText="Shown to staff in the admin and to customers wherever the store is named."
          />
          <TextField
            label="Store contact email"
            value={value('contactEmail')}
            autoComplete="off"
            disabled={!canManage || pending}
            onChange={(next: string) => set('contactEmail', next)}
            helpText="Where customers reach you. Leave blank if you would rather not publish one."
          />
          <TextField
            label="Store phone"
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
                Save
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

      <SettingsCard title="Store defaults">
        <BlockStack gap="300">
          <Select
            label="Time zone"
            options={initial.choices.timeZones as { label: string; value: string }[]}
            value={value('timeZone')}
            disabled={!canManage || pending}
            onChange={(next: string) => set('timeZone', next)}
            helpText="Sets the time for when orders and analytics are recorded."
          />
          <Select
            label="Default language"
            options={initial.choices.locales as { label: string; value: string }[]}
            value={value('defaultLocale')}
            disabled={!canManage || pending}
            onChange={(next: string) => set('defaultLocale', next)}
          />
          <Select
            label="Store currency"
            options={initial.choices.currencies as { label: string; value: string }[]}
            value={value('baseCurrency')}
            disabled={!canManage || pending}
            onChange={(next: string) => set('baseCurrency', next)}
            /**
             * Said plainly, because it is the one field here that can do damage.
             * Changing the base currency does not convert anything — it changes
             * what every stored amount MEANS.
             */
            helpText="Prices are stored in this currency. Changing it does not convert existing prices."
          />
          {canManage ? (
            <InlineStack gap="200" blockAlign="center">
              <Button
                variant="primary"
                loading={pending}
                disabled={!dirty(DEFAULTS)}
                onClick={() => save(DEFAULTS)}
              >
                Save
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
    </>
  );
}
