'use client';

/**
 * Web · components/PartnerLeads.tsx
 * What a partner sells: the referrals they have put forward.
 *
 * Nothing records a lead yet, so this screen says so. The alternative that
 * looked more finished — a "Submit a lead" form that accepts a merchant's name
 * and drops it — would be worse than an empty page, because the partner would
 * stop chasing that merchant (R12).
 *
 * The kinds come from `PARTNER_LEAD_KINDS` rather than a list typed here. They
 * are the vocabulary a later referrals module will fill in, and reading them
 * from the contract is what lets that module add a fourth without anyone
 * editing this file (§4.6).
 * Layer: web.
 */

import { BlockStack, Box, Card, EmptyState, InlineStack, Page, Tag, Text, useTranslate } from '@deservefirst/ui';
import { PARTNER_LEAD_KINDS, type PartnerLeadKind } from '@deservefirst/contracts';

/** The catalogue key of each kind; the contract carries the identifier only. */
const LEAD_KIND_LABELS: Record<PartnerLeadKind, string> = {
  plus: 'partner.leads.kind.plus',
  pos: 'partner.leads.kind.pos',
  b2b: 'partner.leads.kind.b2b',
};

export interface PartnerLeadsProps {
  readonly partnerId: string;
}

export function PartnerLeads(_props: PartnerLeadsProps) {
  const t = useTranslate();

  return (
    <Page
      title={t('nav.partner.sales')}
      subtitle={t('page.partnerLeads.sub')}
    >
      <BlockStack gap="400">
        <Card padding="0">
          <EmptyState
            art="inbox"
            heading={t('partner.leads.empty')}
            description={t('partner.leads.empty.body')}
            detail={t('partner.leads.empty.detail')}
          />
        </Card>

        <Card>
          <Box padding="200">
            <BlockStack gap="300" inlineAlign="start">
              <Text as="h3" variant="headingSm">
                {t('partner.leads.kinds')}
              </Text>
              <InlineStack gap="200" wrap>
                {PARTNER_LEAD_KINDS.map((kind) => (
                  <Tag key={kind}>{t(LEAD_KIND_LABELS[kind])}</Tag>
                ))}
              </InlineStack>
              <Text as="p" tone="subdued">
                {t('partner.leads.kinds.body')}
              </Text>
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
