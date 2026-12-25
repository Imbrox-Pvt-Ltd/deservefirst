'use client';

/**
 * Web · components/partners/LeadTable.tsx
 * The leads an organization has sent and what became of each, on the leads
 * screen and in short on Home.
 * Layer: web.
 */

import type { PartnerLeadStatus } from '@deservefirst/contracts';
import { Badge, IndexTable, Text, useTranslate } from '@deservefirst/ui';

import type { PartnerLeadDto } from '../../lib/partner-records';
import { useReaderTime } from '../../lib/reader-time';

export const LEAD_TONE: Readonly<Record<PartnerLeadStatus, 'success' | 'critical' | 'info'>> = {
  submitted: 'info', accepted: 'success', declined: 'critical',
};

export function LeadTable({ leads, total }: { readonly leads: readonly PartnerLeadDto[]; readonly total?: number }) {
  const t = useTranslate();
  const time = useReaderTime();
  return (
    <IndexTable
      resourceName={{ singular: t('partner.lead.one'), plural: t('partner.lead.many') }}
      itemCount={leads.length}
      total={total === undefined ? undefined : String(total)}
      selectable={false}
      headings={[
        { title: t('partner.lead.column.business') },
        { title: t('partner.lead.column.kind') },
        { title: t('platform.column.status') },
        { title: t('partner.lead.column.sent') },
      ]}
    >
      {leads.map((lead, index) => (
        <IndexTable.Row id={lead.id} key={lead.id} position={index}>
          <IndexTable.Cell asHeader>
            <Text as="span" breakWord>{lead.businessName ?? ''}</Text>
            <Text as="p" variant="bodySm" tone="subdued" breakWord>
              {[lead.firstName, lead.lastName].filter(Boolean).join(' ')}
            </Text>
          </IndexTable.Cell>
          <IndexTable.Cell>{t(`partner.leads.kind.${lead.kind}`)}</IndexTable.Cell>
          <IndexTable.Cell>
            <Badge tone={LEAD_TONE[lead.status]}>{t(`partner.lead.status.${lead.status}`)}</Badge>
            {lead.answer ? <Text as="p" variant="bodySm" tone="subdued" breakWord>{lead.answer}</Text> : null}
          </IndexTable.Cell>
          <IndexTable.Cell>{time(lead.createdAt, { withTime: false }) ?? ''}</IndexTable.Cell>
        </IndexTable.Row>
      ))}
    </IndexTable>
  );
}
