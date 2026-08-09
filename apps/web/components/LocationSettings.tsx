'use client';

/**
 * Web · components/LocationSettings.tsx
 * The places a store holds stock and fulfils orders from.
 *
 * This section said "not part of this install yet" while the inventory module
 * shipped locations, held rows for them, served them over the API and declared
 * `/store/:handle/settings/locations` in its own manifest. A placeholder is
 * honest when nothing is there; over a feature that exists it is simply wrong,
 * and it sends a merchant looking for a screen they already have.
 *
 * Read-only, and it says so. Creating and editing a location is not built here
 * yet, and a form that looked editable would be the defect this batch spent its
 * time removing.
 * Layer: web.
 */

import {
  Badge,
  BlockStack,
  InlineStack,
  SettingsCard,
  Text,
} from '@deservefirst/ui';

export interface LocationSettingsDto {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly countryCode: string;
  readonly fulfilsOrders: boolean;
  readonly archivedAt: string | null;
}

export function LocationSettings({ locations }: { readonly locations: readonly LocationSettingsDto[] }) {
  const live = locations.filter((location) => location.archivedAt === null);

  return (
    <SettingsCard title="Locations">
      <BlockStack gap="400">
        <Text as="p" tone="subdued" variant="bodySm">
          Stock is counted per location, and only locations that fulfil orders can be picked
          from at checkout.
        </Text>

        {locations.length === 0 ? (
          <Text as="p" tone="subdued">
            No locations yet. Stock has nowhere to live until there is one.
          </Text>
        ) : (
          <BlockStack gap="300">
            {locations.map((location) => (
              <InlineStack key={location.id} align="space-between" blockAlign="start" gap="300">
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
              </InlineStack>
            ))}
          </BlockStack>
        )}

        <Text as="p" tone="subdued" variant="bodySm">
          {live.length === 1 ? '1 active location' : `${live.length} active locations`}. Adding and
          editing locations is not part of this install yet.
        </Text>
      </BlockStack>
    </SettingsCard>
  );
}
