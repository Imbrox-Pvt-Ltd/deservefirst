'use client';

/**
 * Web · components/LocationSettings.tsx
 * The places a store holds stock and fulfils orders from.
 *
 * This section claimed "not part of this install" while the inventory module
 * shipped locations, held rows for them and declared this very route in its
 * manifest; Batch 11 made it list them, and this makes them editable.
 *
 * The two refusals come from the API rather than being predicted here. Whether
 * a location can be archived depends on stock it holds and on how many other
 * locations still fulfil orders — neither of which this screen can know without
 * asking, and a button greyed out on a guess is worse than a clear refusal.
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
import { useState } from 'react';

import { createLocation, saveLocation, setLocationArchived } from '../app/actions/locations';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface LocationSettingsDto {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly countryCode: string;
  readonly fulfilsOrders: boolean;
  readonly archivedAt: string | null;
  readonly version: number;
}

export interface LocationSettingsProps {
  readonly handle: string;
  readonly locations: readonly LocationSettingsDto[];
  readonly countries: readonly { value: string; label: string }[];
  readonly canManage: boolean;
}

const BLANK = { name: '', address: '', countryCode: 'US', fulfilsOrders: true };

/** A location as its form holds it. */
const formOf = (location: LocationSettingsDto) => ({
  name: location.name,
  address: location.address ?? '',
  countryCode: location.countryCode,
  fulfilsOrders: location.fulfilsOrders,
});

const same = (one: typeof BLANK, other: typeof BLANK) =>
  JSON.stringify(one) === JSON.stringify(other);

export function LocationSettings({
  handle,
  locations,
  countries,
  canManage,
}: LocationSettingsProps) {
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState(BLANK);
  const [pending, startTransition] = useFormWork(setError);
  const t = useTranslate();

  const opened = locations.find((location) => location.id === editing);
  const editDirty = opened !== undefined && !same(edit, formOf(opened));
  useUnsavedChanges(editDirty || (adding && !same(draft, BLANK)));

  const live = locations.filter((location) => location.archivedAt === null);

  const run = (work: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) =>
    startTransition(async () => {
      setError(null);
      const result = await work();
      if (!result.ok) {
        setError(result.error ?? t('locations.failed'));
        return;
      }
      done?.();
    });

  const startEdit = (location: LocationSettingsDto) => {
    setEditing(location.id);
    setEdit(formOf(location));
  };

  return (
    <SettingsCard title={t('locations.title')}>
      <BlockStack gap="400">
        <Text as="p" tone="subdued" variant="bodySm">
          {t('locations.subtitle')}
        </Text>

        {error ? (
          <Banner tone="critical" title={t('locations.failed')} onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {locations.length === 0 ? (
          <Text as="p" tone="subdued">
            {t('locations.empty')}
          </Text>
        ) : (
          <BlockStack gap="400">
            {locations.map((location) => (
              <BlockStack key={location.id} gap="200">
                <InlineStack align="space-between" blockAlign="start" gap="300">
                  <BlockStack gap="50">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="h3" variant="headingSm">
                        {location.name}
                      </Text>
                      {location.archivedAt ? <Badge>{t('locations.badge.archived')}</Badge> : null}
                      {/**
                        * The distinction that decides whether stock here can be
                        * sold. A location that holds inventory but fulfils
                        * nothing is a warehouse, and a merchant who cannot see
                        * which is which cannot explain why an order failed.
                        */}
                      {location.fulfilsOrders ? (
                        <Badge tone="success">{t('locations.badge.fulfils')}</Badge>
                      ) : (
                        <Badge>{t('locations.badge.stockOnly')}</Badge>
                      )}
                    </InlineStack>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {location.address ?? t('locations.noAddress')} · {location.countryCode}
                    </Text>
                  </BlockStack>

                  {canManage ? (
                    <InlineStack gap="200">
                      <Button
                        size="slim"
                        // One is edited at a time, and opening a second would
                        // drop what was typed in the first.
                        disabled={pending || (editDirty && editing !== location.id)}
                        onClick={() => (editing === location.id ? setEditing(null) : startEdit(location))}
                      >
                        {editing === location.id ? t('locations.close') : t('locations.edit')}
                      </Button>
                      <Button
                        size="slim"
                        disabled={pending}
                        onClick={() =>
                          run(() =>
                            setLocationArchived(
                              handle,
                              location.id,
                              location.version,
                              location.archivedAt === null,
                            ),
                          )
                        }
                      >
                        {location.archivedAt ? t('locations.restore') : t('locations.archive')}
                      </Button>
                    </InlineStack>
                  ) : null}
                </InlineStack>

                {editing === location.id ? (
                  <BlockStack form gap="300">
                    <TextField
                      label={t('locations.field.name')}
                      value={edit.name}
                      autoComplete="off"
                      disabled={pending}
                      onChange={(value: string) => setEdit((c) => ({ ...c, name: value }))}
                    />
                    <TextField
                      label={t('locations.field.address')}
                      value={edit.address}
                      autoComplete="off"
                      disabled={pending}
                      onChange={(value: string) => setEdit((c) => ({ ...c, address: value }))}
                    />
                    <Select
                      label={t('locations.field.country')}
                      options={countries as { label: string; value: string }[]}
                      value={edit.countryCode}
                      disabled={pending}
                      onChange={(value: string) => setEdit((c) => ({ ...c, countryCode: value }))}
                    />
                    <Checkbox
                      label={t('locations.field.fulfils')}
                      checked={edit.fulfilsOrders}
                      disabled={pending}
                      onChange={(value: boolean) => setEdit((c) => ({ ...c, fulfilsOrders: value }))}
                      helpText={t('locations.field.fulfils.help')}
                    />
                    <InlineStack gap="200">
                      <Button
                        submit
                        variant="primary"
                        loading={pending}
                        onClick={() =>
                          run(
                            () =>
                              saveLocation(handle, location.id, location.version, {
                                name: edit.name,
                                address: edit.address.trim() === '' ? null : edit.address,
                                countryCode: edit.countryCode,
                                fulfilsOrders: edit.fulfilsOrders,
                              }),
                            () => setEditing(null),
                          )
                        }
                      >
                        {t('locations.save')}
                      </Button>
                    </InlineStack>
                  </BlockStack>
                ) : null}
              </BlockStack>
            ))}
          </BlockStack>
        )}

        <Text as="p" tone="subdued" variant="bodySm">
          {live.length === 1
            ? t('locations.count.one')
            : t('locations.count.many', { count: live.length })}
        </Text>

        {canManage ? (
          adding ? (
            <BlockStack form gap="300">
              <Text as="h3" variant="headingSm">
                {t('locations.add.title')}
              </Text>
              <TextField
                label={t('locations.field.name')}
                value={draft.name}
                autoComplete="off"
                disabled={pending}
                onChange={(value: string) => setDraft((c) => ({ ...c, name: value }))}
              />
              <TextField
                label={t('locations.field.address')}
                value={draft.address}
                autoComplete="off"
                disabled={pending}
                onChange={(value: string) => setDraft((c) => ({ ...c, address: value }))}
              />
              <Select
                label={t('locations.field.country')}
                options={countries as { label: string; value: string }[]}
                value={draft.countryCode}
                disabled={pending}
                onChange={(value: string) => setDraft((c) => ({ ...c, countryCode: value }))}
              />
              <Checkbox
                label={t('locations.field.fulfils')}
                checked={draft.fulfilsOrders}
                disabled={pending}
                onChange={(value: boolean) => setDraft((c) => ({ ...c, fulfilsOrders: value }))}
              />
              <InlineStack gap="200">
                <Button
                  submit
                  variant="primary"
                  loading={pending}
                  disabled={draft.name.trim() === ''}
                  onClick={() =>
                    run(
                      () =>
                        createLocation(handle, {
                          name: draft.name,
                          address: draft.address.trim() === '' ? null : draft.address,
                          countryCode: draft.countryCode,
                          fulfilsOrders: draft.fulfilsOrders,
                        }),
                      () => {
                        setAdding(false);
                        setDraft(BLANK);
                      },
                    )
                  }
                >
                  {t('locations.add.action')}
                </Button>
                <Button disabled={pending} onClick={() => setAdding(false)}>
                  {t('locations.add.cancel')}
                </Button>
              </InlineStack>
            </BlockStack>
          ) : (
            <InlineStack gap="200">
              <Button onClick={() => setAdding(true)}>{t('locations.add.action')}</Button>
            </InlineStack>
          )
        ) : (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('locations.readOnly')}
          </Text>
        )}
      </BlockStack>
    </SettingsCard>
  );
}
