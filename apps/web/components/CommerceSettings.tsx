'use client';

/**
 * Web · components/CommerceSettings.tsx
 * What a store charges for delivery, and how it takes money.
 *
 * Both are lists a merchant reads far more often than they edit — "what do we
 * charge to France" and "is cash on delivery still on" — so the screens are
 * built around reading, with one switch each. Creating a rate or a method is a
 * form with real rules and is not here yet; the screens say so rather than
 * offering a button that does nothing.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Card,
  Checkbox,
  InlineStack,
  Text,
  useAction,
  useTranslate,
} from '@deservefirst/ui';

import { setPaymentMethodActive, setShippingRateActive } from '../app/actions/commerce-settings';
import type { MoneyDto } from '../lib/types';
import { formatMoney } from '../lib/types';

export interface ShippingRateDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly price: MoneyDto;
  readonly countries: readonly string[] | null;
  readonly active: boolean;
}

export interface PaymentMethodDto {
  readonly id: string;
  readonly name: string;
  readonly instructions: string;
  readonly requiresApproval: boolean;
  readonly active: boolean;
}

/**
 * How a zone reads.
 *
 * An empty or absent country list means EVERYWHERE — the rest-of-world zone
 * every store needs so a customer from an unlisted country is quoted something
 * rather than told there is no delivery. Rendering that as "0 countries" would
 * invert its meaning, which is the kind of mistake that goes unnoticed until a
 * merchant deletes the only rate that was working.
 */
function zoneOf(t: ReturnType<typeof useTranslate>, countries: readonly string[] | null): string {
  if (!countries || countries.length === 0) return t('zones.everywhereElse');
  if (countries.length <= 4) return countries.join(', ');
  return t('zones.more', { countries: countries.slice(0, 4).join(', '), count: countries.length - 4 });
}

function Row({
  title,
  meta,
  detail,
  badge,
  active,
  onToggle,
  label,
}: {
  title: string;
  meta?: string;
  detail?: string | null;
  badge?: React.ReactNode;
  active: boolean;
  onToggle: (next: boolean) => Promise<void>;
  label: string;
}) {
  const { pending, run } = useAction(onToggle);

  return (
    <Box paddingBlock="400" borderBlockEndWidth="025" borderColor="border">
      <InlineStack align="space-between" blockAlign="start" gap="400">
        <BlockStack gap="100">
          <InlineStack gap="200">
            <Text as="h3" variant="headingSm">
              {title}
            </Text>
            {badge}
            {/* The state is a word as well as a switch: a toggle read on its
                own tells somebody nothing about which way is on. */}
            <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : 'Inactive'}</Badge>
          </InlineStack>
          {meta ? (
            <Text as="p" variant="bodySm" tone="subdued">
              {meta}
            </Text>
          ) : null}
          {detail ? (
            <Text as="p" variant="bodySm" tone="subdued">
              {detail}
            </Text>
          ) : null}
        </BlockStack>

        <Checkbox
          label={label}
          labelHidden
          checked={active}
          disabled={pending}
          onChange={(next) => void run(next)}
        />
      </InlineStack>
    </Box>
  );
}

export function ShippingSettings({
  handle,
  rates,
}: {
  handle: string;
  /** Null means the list could not be read — not that there are none. */
  rates: readonly ShippingRateDto[] | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const t = useTranslate();

  return (
    <Card padding="500">
      <BlockStack gap="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            {t('commerce.shipping.title')}
          </Text>
          <Text as="p" variant="bodyMd" tone="subdued">
            {t('commerce.shipping.subtitle')}
          </Text>
        </BlockStack>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {rates === null ? (
          <Banner tone="critical" title={t('commerce.shipping.unreadable.title')}>
            {t('commerce.shipping.unreadable.body')}
          </Banner>
        ) : rates.length === 0 ? (
          <Banner tone="warning" title={t('commerce.shipping.none.title')}>
            {t('commerce.shipping.none.body')}
          </Banner>
        ) : null}

        {(rates ?? []).map((rate) => (
          <Row
            key={rate.id}
            title={rate.name}
            meta={`${formatMoney(rate.price)} · ${zoneOf(t, rate.countries)}`}
            detail={rate.description}
            active={rate.active}
            label={t('commerce.shipping.offer', { name: rate.name })}
            onToggle={async (next) => {
              const result = await setShippingRateActive(handle, rate.id, next);
              setError(result.ok ? null : (result.error ?? t('commerce.shipping.failed')));
            }}
          />
        ))}
      </BlockStack>
    </Card>
  );
}

export function PaymentSettings({
  handle,
  methods,
}: {
  handle: string;
  /** Null means the list could not be read — not that there are none. */
  methods: readonly PaymentMethodDto[] | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const t = useTranslate();

  return (
    <Card padding="500">
      <BlockStack gap="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            {t('commerce.payments.title')}
          </Text>
          <Text as="p" variant="bodyMd" tone="subdued">
            {t('commerce.payments.subtitle')}
          </Text>
        </BlockStack>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {methods === null ? (
          <Banner tone="critical" title={t('commerce.payments.unreadable.title')}>
            {t('commerce.payments.unreadable.body')}
          </Banner>
        ) : methods.length === 0 ? (
          <Banner tone="warning" title={t('commerce.payments.none.title')}>
            {t('commerce.payments.none.body')}
          </Banner>
        ) : null}

        {(methods ?? []).map((method) => (
          <Row
            key={method.id}
            title={method.name}
            badge={
              method.requiresApproval ? (
                <Badge tone="attention">{t('commerce.payments.needsApproval')}</Badge>
              ) : undefined
            }
            detail={method.instructions}
            active={method.active}
            label={t('commerce.payments.offer', { name: method.name })}
            onToggle={async (next) => {
              const result = await setPaymentMethodActive(handle, method.id, next);
              setError(result.ok ? null : (result.error ?? t('commerce.payments.failed')));
            }}
          />
        ))}
      </BlockStack>
    </Card>
  );
}
