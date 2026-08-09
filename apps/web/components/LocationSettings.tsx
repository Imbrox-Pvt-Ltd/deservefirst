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
} from '@deservefirst/ui';
import { useState, useTransition } from 'react';

import { createLocation, saveLocation, setLocationArchived } from '../app/actions/locations';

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
  const [pending, startTransition] = useTransition();

  const live = locations.filter((location) => location.archivedAt === null);

  const run = (work: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) =>
    startTransition(async () => {
      setError(null);
      const result = await work();
      if (!result.ok) {
        setError(result.error ?? 'That did not work.');
        return;
      }
      done?.();
    });

  const startEdit = (location: LocationSettingsDto) => {
    setEditing(location.id);
    setEdit({
      name: location.name,
      address: location.address ?? '',
      countryCode: location.countryCode,
      fulfilsOrders: location.fulfilsOrders,
    });
  };

  return (
    <SettingsCard title="Locations">
      <BlockStack gap="400">
        <Text as="p" tone="subdued" variant="bodySm">
          Stock is counted per location, and only locations that fulfil orders can be picked
          from at checkout.
        </Text>

        {error ? (
          <Banner tone="critical" title="That did not work" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {locations.length === 0 ? (
          <Text as="p" tone="subdued">
            No locations yet. Stock has nowhere to live until there is one.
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
                      {location.archivedAt ? <Badge>Archived</Badge> : null}
                      {/**
                        * The distinction that decides whether stock here can be
                        * sold. A location that holds inventory but fulfils
                        * nothing is a warehouse, and a merchant who cannot see
                        * which is which cannot explain why an order failed.
                        */}
                      {location.fulfilsOrders ? (
                        <Badge tone="success">Fulfils orders</Badge>
                      ) : (
                        <Badge>Stock only</Badge>
                      )}
                    </InlineStack>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {location.address ?? 'No address'} · {location.countryCode}
                    </Text>
                  </BlockStack>

                  {canManage ? (
                    <InlineStack gap="200">
                      <Button
                        size="slim"
                        disabled={pending}
                        onClick={() => (editing === location.id ? setEditing(null) : startEdit(location))}
                      >
                        {editing === location.id ? 'Close' : 'Edit'}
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
                        {location.archivedAt ? 'Restore' : 'Archive'}
                      </Button>
                    </InlineStack>
                  ) : null}
                </InlineStack>

                {editing === location.id ? (
                  <BlockStack gap="300">
                    <TextField
                      label="Name"
                      value={edit.name}
                      autoComplete="off"
                      disabled={pending}
                      onChange={(value: string) => setEdit((c) => ({ ...c, name: value }))}
                    />
                    <TextField
                      label="Address"
                      value={edit.address}
                      autoComplete="off"
                      disabled={pending}
                      onChange={(value: string) => setEdit((c) => ({ ...c, address: value }))}
                    />
                    <Select
                      label="Country"
                      options={countries as { label: string; value: string }[]}
                      value={edit.countryCode}
                      disabled={pending}
                      onChange={(value: string) => setEdit((c) => ({ ...c, countryCode: value }))}
                    />
                    <Checkbox
                      label="Fulfils orders"
                      checked={edit.fulfilsOrders}
                      disabled={pending}
                      onChange={(value: boolean) => setEdit((c) => ({ ...c, fulfilsOrders: value }))}
                      helpText="Turn this off for a location that holds stock but never ships it."
                    />
                    <InlineStack gap="200">
                      <Button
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
                        Save
                      </Button>
                    </InlineStack>
                  </BlockStack>
                ) : null}
              </BlockStack>
            ))}
          </BlockStack>
        )}

        <Text as="p" tone="subdued" variant="bodySm">
          {live.length === 1 ? '1 active location' : `${live.length} active locations`}.
        </Text>

        {canManage ? (
          adding ? (
            <BlockStack gap="300">
              <Text as="h3" variant="headingSm">
                Add a location
              </Text>
              <TextField
                label="Name"
                value={draft.name}
                autoComplete="off"
                disabled={pending}
                onChange={(value: string) => setDraft((c) => ({ ...c, name: value }))}
              />
              <TextField
                label="Address"
                value={draft.address}
                autoComplete="off"
                disabled={pending}
                onChange={(value: string) => setDraft((c) => ({ ...c, address: value }))}
              />
              <Select
                label="Country"
                options={countries as { label: string; value: string }[]}
                value={draft.countryCode}
                disabled={pending}
                onChange={(value: string) => setDraft((c) => ({ ...c, countryCode: value }))}
              />
              <Checkbox
                label="Fulfils orders"
                checked={draft.fulfilsOrders}
                disabled={pending}
                onChange={(value: boolean) => setDraft((c) => ({ ...c, fulfilsOrders: value }))}
              />
              <InlineStack gap="200">
                <Button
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
                  Add location
                </Button>
                <Button disabled={pending} onClick={() => setAdding(false)}>
                  Cancel
                </Button>
              </InlineStack>
            </BlockStack>
          ) : (
            <InlineStack gap="200">
              <Button onClick={() => setAdding(true)}>Add location</Button>
            </InlineStack>
          )
        ) : (
          <Text as="p" tone="subdued" variant="bodySm">
            Your seat can see locations but not change them.
          </Text>
        )}
      </BlockStack>
    </SettingsCard>
  );
}
