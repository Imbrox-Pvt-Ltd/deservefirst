'use client';

/**
 * Web · components/InventoryList.tsx
 * Stock by location, with the count editable in place.
 *
 * This is the one list that is not the generic EntityList, and deliberately so:
 * every other list navigates to a detail screen to change something, but a
 * stocktake means touching twenty rows in a row. Sending someone to a detail
 * page and back for each one is how a merchant ends up doing it in a spreadsheet
 * instead.
 *
 * The location lives in the URL (`?location_id=`), like every other piece of
 * list state (§24.3) — so a count of one warehouse can be bookmarked and shared.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type CSSProperties } from 'react';

import {
  Badge,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Page,
  Select,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { adjustStock, recountStock } from '../app/actions/inventory';
import type { InventoryLevelDto, LocationDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface InventoryListProps {
  readonly handle: string;
  readonly locations: readonly LocationDto[];
  readonly levels: readonly InventoryLevelDto[];
  readonly locationId: string | null;
}

export function InventoryList({ handle, locations, levels, locationId }: InventoryListProps) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const setLocation = (next: string) => {
    const query = new URLSearchParams(searchParams.toString());
    if (next) query.set('location_id', next);
    else query.delete('location_id');
    router.push(query.toString() ? `${pathname}?${query}` : pathname);
  };

  /**
   * Whatever the API returned. The location narrowing happens there now — see
   * the route — so filtering again here would only be able to remove rows the
   * server already decided belong, and would hide the bug rather than fix it.
   */
  const shown = levels;

  return (
    <Page
      title={t('inventory.title')}
      subtitle={locations.length === 0 ? t('inventory.noLocations') : undefined}
    >
      <BlockStack gap="400">
        <Card>
          <Box padding="400">
            <InlineStack gap="300" blockAlign="end">
              <Box minWidth="260px">
                <Select
                  label={t('inventory.location')}
                  options={[
                    { label: t('inventory.location.all'), value: '' },
                    ...locations.map((location) => ({ label: location.name, value: location.id })),
                  ]}
                  value={locationId ?? ''}
                  onChange={setLocation}
                />
              </Box>
              <Text as="p" tone="subdued">
                {t(shown.length === 1 ? 'inventory.count.one' : 'inventory.count.many', {
                  count: shown.length,
                })}
              </Text>
            </InlineStack>
          </Box>
        </Card>

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <div style={ROW_GRID}>
              <Text as="span" variant="headingSm">{t('inventory.column.product')}</Text>
              <Text as="span" variant="headingSm">{t('inventory.column.sku')}</Text>
              <Text as="span" variant="headingSm">{t('inventory.column.incoming')}</Text>
              <Text as="span" variant="headingSm">{t('inventory.column.committed')}</Text>
              <Text as="span" variant="headingSm">{t('inventory.column.available')}</Text>
              <Text as="span" variant="headingSm">{t('inventory.column.onHand')}</Text>
            </div>
          </Box>

          {shown.length === 0 ? (
            <Box padding="500">
              <Text as="p" tone="subdued">{t('inventory.empty')}</Text>
            </Box>
          ) : (
            shown.map((level) => (
              <LevelRow
                key={level.id}
                handle={handle}
                level={level}
                locationName={locations.find((entry) => entry.id === level.locationId)?.name ?? '—'}
                showLocation={!locationId}
              />
            ))
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}

function LevelRow({
  handle,
  level,
  locationName,
  showLocation,
}: {
  handle: string;
  level: InventoryLevelDto;
  locationName: string;
  showLocation: boolean;
}) {
  const t = useTranslate();
  const [count, setCount] = useState(String(level.onHand));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const dirty = count.trim() !== String(level.onHand);
  useUnsavedChanges(dirty);

  const save = () => {
    const onHand = Number(count);
    if (!Number.isInteger(onHand)) {
      setError(t('inventory.error.wholeUnits'));
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await recountStock(handle, {
        locationId: level.locationId,
        productId: level.productId,
        variantId: level.variantId,
        onHand,
      });
      if (!result.ok) setError(result.error ?? t('inventory.error.save'));
    });
  };

  const move = (delta: number) => {
    setError(null);
    startTransition(async () => {
      const result = await adjustStock(handle, {
        locationId: level.locationId,
        productId: level.productId,
        variantId: level.variantId,
        delta,
        // A nudge from the list is a correction, not a sale or a receipt. Naming
        // it honestly matters more than picking a friendlier-sounding reason.
        reason: 'correction',
        title: level.title,
      });
      if (!result.ok) setError(result.error ?? t('inventory.error.adjust'));
      else setCount(String(result.data?.onHand ?? level.onHand));
    });
  };

  return (
    <Box padding="400" borderBlockEndWidth="025" borderColor="border">
      <div style={ROW_GRID}>
        <BlockStack gap="50">
          <Text as="span" fontWeight="semibold">{level.title}</Text>
          {showLocation ? (
            <Text as="span" tone="subdued" variant="bodySm">{locationName}</Text>
          ) : null}
          {error ? <Text as="span" tone="critical" variant="bodySm">{error}</Text> : null}
        </BlockStack>

        <Text as="span" tone="subdued">{level.sku ?? '—'}</Text>
        <Text as="span">{level.incoming}</Text>
        <Text as="span">{level.committed}</Text>

        {/* Negative on hand is kept as evidence, but nothing is sellable. */}
        {level.onHand < 0 ? (
          <Badge tone="critical">{t('inventory.owes', { count: Math.abs(level.onHand) })}</Badge>
        ) : (
          <Text as="span">{level.available}</Text>
        )}

        <InlineStack gap="150" blockAlign="center" wrap={false}>
          <Button size="slim" disabled={pending} onClick={() => move(-1)} accessibilityLabel={t('inventory.removeOne')}>
            −
          </Button>
          <Box minWidth="72px">
            <TextField
              label={t('inventory.column.onHand')}
              labelHidden
              type="number"
              value={count}
              autoComplete="off"
              disabled={pending}
              onChange={setCount}
              onBlur={() => dirty && save()}
            />
          </Box>
          <Button size="slim" disabled={pending} onClick={() => move(1)} accessibilityLabel={t('inventory.addOne')}>
            +
          </Button>
        </InlineStack>
      </div>
    </Box>
  );
}

/**
 * The column track, shared by the header and every row so they line up.
 *
 * A grid rather than an InlineStack of percentage-width boxes: those percentages
 * are of the CONTENT box, so the stepper never fitted and wrapped onto its own
 * line under the product name.
 */
const ROW_GRID: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(180px, 3fr) 1fr 1fr 1fr 1fr 200px',
  gap: 16,
  alignItems: 'center',
};
