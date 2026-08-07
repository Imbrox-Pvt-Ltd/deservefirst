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
function zoneOf(countries: readonly string[] | null): string {
  if (!countries || countries.length === 0) return 'Everywhere else';
  if (countries.length <= 4) return countries.join(', ');
  return `${countries.slice(0, 4).join(', ')} and ${countries.length - 4} more`;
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

  return (
    <Card padding="500">
      <BlockStack gap="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            Shipping rates
          </Text>
          <Text as="p" variant="bodyMd" tone="subdued">
            What a customer is quoted at checkout. A rate that is off is not offered.
          </Text>
        </BlockStack>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {rates === null ? (
          <Banner tone="critical" title="Could not load rates">
            Delivery may be turned off for this store, or the API did not answer. This is not
            the same as having no rates — nothing has been changed.
          </Banner>
        ) : rates.length === 0 ? (
          <Banner tone="warning" title="No rates configured">
            Checkout cannot quote delivery, so nobody can complete an order. Rates are added
            through the API until this screen can create them.
          </Banner>
        ) : null}

        {(rates ?? []).map((rate) => (
          <Row
            key={rate.id}
            title={rate.name}
            meta={`${formatMoney(rate.price)} · ${zoneOf(rate.countries)}`}
            detail={rate.description}
            active={rate.active}
            label={`Offer ${rate.name} at checkout`}
            onToggle={async (next) => {
              const result = await setShippingRateActive(handle, rate.id, next);
              setError(result.ok ? null : (result.error ?? 'Could not change that rate'));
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

  return (
    <Card padding="500">
      <BlockStack gap="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            Payment methods
          </Text>
          <Text as="p" variant="bodyMd" tone="subdued">
            How a customer pays. These are the ones this store takes itself — a provider an app
            installs is managed through that app.
          </Text>
        </BlockStack>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {methods === null ? (
          <Banner tone="critical" title="Could not load payment methods">
            Payments may be turned off for this store, or the API did not answer. This is not
            the same as having none — nothing has been changed.
          </Banner>
        ) : methods.length === 0 ? (
          <Banner tone="warning" title="No payment methods">
            Checkout has nothing to offer, so nobody can complete an order.
          </Banner>
        ) : null}

        {(methods ?? []).map((method) => (
          <Row
            key={method.id}
            title={method.name}
            badge={
              method.requiresApproval ? (
                <Badge tone="attention">Needs approval</Badge>
              ) : undefined
            }
            detail={method.instructions}
            active={method.active}
            label={`Offer ${method.name} at checkout`}
            onToggle={async (next) => {
              const result = await setPaymentMethodActive(handle, method.id, next);
              setError(result.ok ? null : (result.error ?? 'Could not change that method'));
            }}
          />
        ))}
      </BlockStack>
    </Card>
  );
}
