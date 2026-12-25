'use client';

/**
 * Web · components/PartnerLeads.tsx
 * What a partner sells: the kinds of lead they may put forward, and the ones
 * they sent with the answer to each.
 *
 * The kinds come from `PARTNER_LEAD_KINDS`, so a fourth one appears here with
 * nobody editing this file (§4.6).
 * Layer: web.
 */

import { BlockStack, Button, Card, EmptyState, Icon, Page, Text, themeMeta, useTranslate, type IconName } from '@deservefirst/ui';
import { PARTNER_LEAD_KINDS, partnerPaths, type PartnerLeadKind } from '@deservefirst/contracts';

import type { PartnerLeadDto, RecordPage } from '../lib/partner-records';
import { LeadTable } from './partners/LeadTable';
import { PageTurner } from './partners/PageTurner';

const LEAD_KIND_ICONS: Record<PartnerLeadKind, IconName> = { plus: 'organization', pos: 'store', b2b: 'team' };

export interface PartnerLeadsProps {
  readonly partnerId: string;
  readonly leads: RecordPage<PartnerLeadDto>;
  /** Whether this seat may send one; the API asks again. */
  readonly canSubmit: boolean;
}

export function PartnerLeads({ partnerId, leads, canSubmit }: PartnerLeadsProps) {
  const t = useTranslate();

  return (
    <Page title={t('nav.partner.leads')} subtitle={t('page.partnerLeads.sub')}>
      <BlockStack gap="600">
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">{t('partner.leads.submit')}</Text>
            {PARTNER_LEAD_KINDS.map((kind) => (
              <div className="dfp-lead" key={kind}>
                <Icon name={LEAD_KIND_ICONS[kind]} size={20} />
                <div className="dfp-lead__words">
                  <Text as="h3" variant="headingMd">{t(`partner.leads.kind.${kind}`)}</Text>
                  <Text as="p" tone="subdued">{t(`partner.leads.kind.${kind}.body`, { brand: themeMeta.platformName })}</Text>
                </div>
                {canSubmit ? (
                  <Button url={partnerPaths.leadNew(partnerId, kind)}>{t(`partner.leads.submit.${kind}`)}</Button>
                ) : null}
              </div>
            ))}
            {canSubmit ? null : <Text as="p" tone="subdued">{t('partner.leads.readOnly')}</Text>}
          </BlockStack>
        </Card>

        <Card padding="0" title={t('partner.leads.submitted')}>
          {leads.nodes.length > 0 ? (
            <>
              <LeadTable leads={leads.nodes} total={leads.totalCount} />
              <PageTurner pageInfo={leads.pageInfo} />
            </>
          ) : (
            <EmptyState art="inbox" heading={t('partner.leads.empty')} description={t('partner.leads.empty.body')} />
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}
