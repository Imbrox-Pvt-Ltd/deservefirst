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

import { BlockStack, Card, EmptyState, Icon, Page, Text, useTranslate, type IconName } from '@deservefirst/ui';
import { PARTNER_LEAD_KINDS, type PartnerLeadKind } from '@deservefirst/contracts';

/** The catalogue key of each kind; the contract carries the identifier only. */
const LEAD_KIND_LABELS: Record<PartnerLeadKind, string> = {
  plus: 'partner.leads.kind.plus',
  pos: 'partner.leads.kind.pos',
  b2b: 'partner.leads.kind.b2b',
};

const LEAD_KIND_ICONS: Record<PartnerLeadKind, IconName> = { plus: 'organization', pos: 'store', b2b: 'team' };

export interface PartnerLeadsProps {
  readonly partnerId: string;
}

export function PartnerLeads(_props: PartnerLeadsProps) {
  const t = useTranslate();

  return (
    <Page title={t('nav.partner.leads')} subtitle={t('page.partnerLeads.sub')}>
      <BlockStack gap="600">
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">{t('partner.leads.kinds')}</Text>
            {PARTNER_LEAD_KINDS.map((kind) => (
              <div className="dfp-lead" key={kind}>
                <Icon name={LEAD_KIND_ICONS[kind]} size={20} />
                <Text as="h3" variant="headingMd">{t(LEAD_KIND_LABELS[kind])}</Text>
              </div>
            ))}
            <Text as="p" tone="subdued">{t('partner.leads.kinds.body')}</Text>
          </BlockStack>
        </Card>

        <Card padding="0" title={t('partner.leads.submitted')}>
          <EmptyState
            art="inbox"
            heading={t('partner.leads.empty')}
            description={t('partner.leads.empty.body')}
            detail={t('partner.leads.empty.detail')}
          />
        </Card>
      </BlockStack>
    </Page>
  );
}
