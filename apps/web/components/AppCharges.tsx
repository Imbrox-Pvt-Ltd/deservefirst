'use client';

/**
 * Web · components/AppCharges.tsx
 * What apps are asking this store to pay, and what it already pays.
 *
 * Pending charges lead, because they are the only rows that need a decision and
 * the only ones where doing nothing has a cost — an app waiting on approval is
 * an app not working. Everything else is a record.
 *
 * The amount is stated before the button, in full, with the interval and the
 * trial. A merchant approving "Pro plan" should not have to open anything to
 * find out it is $29 a month after fourteen days.
 * Layer: web.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Badge, Banner, BlockStack, Button, InlineStack, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import { decideCharge } from '../app/actions/billing';
import type { AppChargeDto } from '../lib/types';

type Translate = ReturnType<typeof useTranslate>;

const TONE = {
  pending: 'attention',
  active: 'success',
  declined: undefined,
  cancelled: undefined,
  expired: undefined,
} as const;

function priceLine(t: Translate, charge: AppChargeDto): string {
  const price = `${charge.price.amount} ${charge.price.currency}`;

  if (charge.kind === 'usage') {
    return t('charges.price.usage', { price: `${charge.cappedAmount?.amount ?? '—'} ${charge.price.currency}` });
  }
  if (charge.kind === 'one_time') return t('charges.price.once', { price });

  const every = t(charge.interval === 'annual' ? 'charges.price.yearly' : 'charges.price.monthly', { price });
  return charge.trialDays > 0 ? t('charges.price.trial', { price: every, days: charge.trialDays }) : every;
}

export function AppCharges({
  handle,
  charges,
  canApprove,
}: {
  readonly handle: string;
  readonly charges: readonly AppChargeDto[];
  readonly canApprove: boolean;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (chargeId: string, decision: 'approve' | 'decline' | 'cancel') =>
    startTransition(async () => {
      setError(null);
      const result = await decideCharge(handle, chargeId, decision);
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      router.refresh();
    });

  const waiting = charges.filter((charge) => charge.status === 'pending');
  const running = charges.filter((charge) => charge.status === 'active');
  const past = charges.filter(
    (charge) => charge.status !== 'pending' && charge.status !== 'active',
  );

  const row = (charge: AppChargeDto, actions: React.ReactNode) => (
    <BlockStack key={charge.id} gap="200">
      <InlineStack align="space-between" blockAlign="start" gap="200">
        <BlockStack gap="100">
          <InlineStack gap="200" blockAlign="center">
            <Text as="span" fontWeight="medium">
              {charge.name}
            </Text>
            <Badge tone={TONE[charge.status]}>{t(`charges.status.${charge.status}`)}</Badge>
            {charge.isTest ? <Badge>{t('charges.test')}</Badge> : null}
          </InlineStack>

          {/* Stated in full before the decision, not behind a link. */}
          <Text as="span" tone="subdued">
            {priceLine(t, charge)}
          </Text>

          {charge.status === 'active' && charge.kind === 'usage' ? (
            <Text as="span" tone="subdued" variant="bodySm">
              {t('charges.used', { used: charge.balanceUsed.amount, left: charge.remaining?.amount ?? '—' })}
            </Text>
          ) : null}
          {charge.status === 'active' && charge.due.amount !== '0.00' ? (
            <Text as="span" tone="subdued" variant="bodySm">
              {t('charges.due', { price: `${charge.due.amount} ${charge.due.currency}` })}
            </Text>
          ) : null}
        </BlockStack>
        {actions}
      </InlineStack>
    </BlockStack>
  );

  return (
    <BlockStack gap="400">
      {error ? (
        <Banner tone="critical" title={t('state.actionFailed')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      {waiting.length > 0 ? (
        <SettingsCard title={t('page.chargesWaiting')}>
          <BlockStack gap="400">
            <Text as="p" tone="subdued">
              {t('charges.waiting.help')}
            </Text>
            {waiting.map((charge) =>
              row(
                charge,
                canApprove ? (
                  <InlineStack gap="200">
                    <Button
                      variant="primary"
                      disabled={pending}
                      onClick={() => run(charge.id, 'approve')}
                    >
                      {t('charges.approve')}
                    </Button>
                    <Button disabled={pending} onClick={() => run(charge.id, 'decline')}>
                      {t('charges.decline')}
                    </Button>
                  </InlineStack>
                ) : null,
              ),
            )}
          </BlockStack>
        </SettingsCard>
      ) : null}

      <SettingsCard title={t('page.activeCharges')}>
        <BlockStack gap="400">
          {running.length === 0 ? (
            <Text as="p" tone="subdued">
              {t('charges.none')}
            </Text>
          ) : (
            running.map((charge) =>
              row(
                charge,
                canApprove ? (
                  <Button
                    variant="tertiary"
                    tone="critical"
                    disabled={pending}
                    onClick={() => run(charge.id, 'cancel')}
                  >
                    {t('charges.cancel')}
                  </Button>
                ) : null,
              ),
            )
          )}
        </BlockStack>
      </SettingsCard>

      {past.length > 0 ? (
        <SettingsCard title={t('page.pastCharges')}>
          <BlockStack gap="400">{past.map((charge) => row(charge, null))}</BlockStack>
        </SettingsCard>
      ) : null}
    </BlockStack>
  );
}
