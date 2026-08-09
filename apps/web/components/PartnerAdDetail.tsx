'use client';

/**
 * Web · components/PartnerAdDetail.tsx
 * One placement request, at its own address — and what "accepted" does not mean.
 *
 * The list can say `accepted` in a badge. It cannot say the thing a partner
 * most needs to know, which is that accepted is not running: the platform sells
 * no placements, delivers none, bills for none, and has no merchant-facing
 * directory for a promoted app to appear in. An operator saying yes records an
 * intention, and that is all it records.
 *
 * A green badge with no other words next to it is a promise. Batch 13 refused
 * to draw a chart of invented impressions here and was right; this screen is
 * the same refusal applied to a single word — the honesty travels with the
 * request instead of sitting once at the top of a list nobody re-reads.
 *
 * Every string is a key. The whole partner ads surface moved onto them in the
 * same pass, so a screen born on literals would have been the only English one
 * left in its own subtree.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Divider,
  InlineStack,
  Link,
  Page,
  Text,
  useTranslate,
} from '@deservefirst/ui';

import { submitCampaign, withdrawCampaign } from '../app/actions/ads';
import type { AdCampaignDto } from './PartnerAds';

const STATUS_TONE: Record<string, 'success' | 'critical' | 'attention' | undefined> = {
  accepted: 'success',
  declined: 'critical',
  submitted: 'attention',
  draft: undefined,
  withdrawn: undefined,
};

export function PartnerAdDetail({
  partnerId,
  campaign,
  appName,
  canManage,
}: {
  readonly partnerId: string;
  readonly campaign: AdCampaignDto;
  /** Resolved by the server; an id is not a name a partner recognises. */
  readonly appName: string | null;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const act = (run: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await run();
      if (!result.ok) {
        setError(result.error ?? t('ads.failed'));
        return;
      }
      router.refresh();
    });

  const date = (value: string | null) =>
    value === null ? null : new Date(value).toLocaleDateString();

  // Named `dates`, not `window`: this is a client component, and shadowing the
  // DOM global inside one is a trap for whoever edits it next.
  const dates =
    campaign.startsOn || campaign.endsOn
      ? t('ads.detail.window.value', {
          from: date(campaign.startsOn) ?? t('ads.detail.window.open'),
          to: date(campaign.endsOn) ?? t('ads.detail.window.open'),
        })
      : t('ads.detail.window.any');

  return (
    <Page title={campaign.name} subtitle={t('ads.detail.subtitle')}>
      <BlockStack gap="400">
        <div>
          <Link url={`/partners/${partnerId}/ads`}>{t('ads.detail.back')}</Link>
        </div>

        {error ? (
          <Banner tone="critical" title={t('ads.failed')} onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {/*
          * The whole point of this route, and it sits ABOVE the request rather
          * than under it. A partner who reads one card reads this one.
          */}
        {campaign.status === 'accepted' ? (
          <Banner tone="info" title={t('ads.detail.accepted.title')}>
            <BlockStack gap="200">
              <Text as="p">{t('ads.detail.accepted.body')}</Text>
              <Text as="p">{t('ads.detail.accepted.next')}</Text>
            </BlockStack>
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="300">
              <InlineStack gap="200" blockAlign="center">
                <Text as="h2" variant="headingSm">{t('ads.detail.state')}</Text>
                <Badge tone={STATUS_TONE[campaign.status]}>
                  {t(`ads.status.${campaign.status}`)}
                </Badge>
              </InlineStack>

              <Text as="p" tone="subdued">{t(`ads.detail.state.${campaign.status}`)}</Text>

              {campaign.awaiting ? (
                <Text as="p" tone="subdued">
                  {t(
                    campaign.awaiting === 'you'
                      ? 'ads.detail.awaiting.you'
                      : 'ads.detail.awaiting.platform',
                  )}
                </Text>
              ) : null}

              {campaign.decidedAt ? (
                <Text as="p" tone="subdued">
                  {t('ads.detail.decidedOn', { date: date(campaign.decidedAt) as string })}
                </Text>
              ) : null}

              {campaign.decisionReason ? (
                <Text as="p">
                  {t('ads.detail.reason', { reason: campaign.decisionReason })}
                </Text>
              ) : null}

              {canManage && (campaign.status === 'draft' || campaign.status === 'submitted') ? (
                <InlineStack gap="200">
                  {campaign.status === 'draft' ? (
                    <Button
                      loading={pending}
                      onClick={() => act(() => submitCampaign(partnerId, campaign.id))}
                    >
                      {t('ads.send')}
                    </Button>
                  ) : null}
                  <Button
                    loading={pending}
                    onClick={() => act(() => withdrawCampaign(partnerId, campaign.id))}
                  >
                    {t('ads.withdraw')}
                  </Button>
                </InlineStack>
              ) : null}
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="400">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">{t('ads.detail.request')}</Text>
              <Divider />

              <Field label={t('ads.detail.app')} value={appName ?? campaign.appId} />
              <Field
                label={t('ads.detail.placement')}
                value={t(`ads.placement.${campaign.placement}`)}
              />
              <Field label={t('ads.detail.window')} value={dates} />
              {campaign.note ? (
                <Field label={t('ads.detail.note')} value={campaign.note} />
              ) : null}
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}

/** A labelled value. Two columns on one line, so the page scans vertically. */
function Field({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <InlineStack gap="200">
      <Text as="span" tone="subdued">{label}</Text>
      <Text as="span">{value}</Text>
    </InlineStack>
  );
}
