'use client';

/**
 * Web · components/platform/PlatformLeads.tsx
 * Every lead partners sent, and the one answer each gets.
 *
 * All that was written is in the dialog: an operator has to read a lead to
 * answer it, and the person in it can be reached from there.
 * Layer: web.
 */

import { useState } from 'react';

import {
  isPartnerLeadKind, PARTNER_LEAD_ANSWER_MAX, PARTNER_LEAD_STATUSES, regionsOf, type Connection,
} from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, enumLabel, Link, ListScreen, Modal, Text, TextField, useLocale, useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';

import { mailto } from '../../lib/mailto';
import { answerPartnerLead } from '../../app/actions/partner-records';
import { formatMerchantDate } from '../../app/format-merchant-date';
import { attempt } from '../../lib/content-attempt';
import type { PlatformLeadDto } from '../../lib/partner-records';
import { LEAD_TONE } from '../partners/LeadTable';
import { useFormWork } from './use-form-work';
import { useOperatorList } from './use-operator-list';

type Countries = readonly { readonly value: string; readonly label: string }[];

function LeadDialog({ lead, countries, onClose }: {
  readonly lead: PlatformLeadDto;
  readonly countries: Countries;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const router = useRouter();
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useFormWork(setError);
  const waiting = lead.status === 'submitted';

  const decide = (accept: boolean) => {
    setError(null);
    if (!accept && answer.trim() === '') return setError(t('platform.leads.error.reason'));
    work(async () => {
      const result = await attempt(() => answerPartnerLead(lead.id, { accept, answer: answer.trim() }));
      if (!result.ok) return setError(t(result.reason ?? 'state.actionFailed', result.params));
      onClose();
      router.refresh();
    });
  };

  const country = countries.find(({ value }) => value === lead.countryCode)?.label ?? lead.countryCode;
  const region = regionsOf(lead.countryCode, locale).find(({ value }) => value === lead.region)?.label ?? lead.region;
  const facts: readonly (readonly [string, React.ReactNode])[] = [
    [t('platform.leads.partner'), lead.partnerName],
    [t('partner.lead.column.kind'), t(`partner.leads.kind.${lead.kind}`)],
    [t('partner.lead.contact'), [lead.firstName, lead.lastName].filter(Boolean).join(' ')],
    [t('partner.lead.email'), lead.email ? <Link url={mailto(lead.email)}>{lead.email}</Link> : null],
    [t('partner.profile.phone'), lead.phone],
    [t('createOrg.website'), lead.website],
    [t('createOrg.country'), [region, country].filter(Boolean).join(', ')],
    [t('platform.leads.already'), lead.onPlatform ? t(`partner.lead.${lead.onPlatform}`) : null],
    [
      isPartnerLeadKind(lead.kind) ? t(`partner.lead.opportunity.${lead.kind}`) : '',
      lead.opportunity ? enumLabel(t, 'partner.lead.answer', lead.opportunity) : null,
    ],
    [t('partner.lead.note'), lead.note],
    [t('platform.leads.answer'), lead.answer],
  ];

  return (
    <Modal
      open
      title={lead.businessName ?? t('partner.lead.one')}
      onClose={onClose}
      primaryAction={waiting
        ? { content: t('platform.leads.accept'), onAction: () => decide(true), loading: pending, disabled: pending }
        : { content: t('kit.close'), onAction: onClose }}
      secondaryAction={waiting ? { content: t('platform.leads.decline'), onAction: () => decide(false), disabled: pending } : undefined}
    >
      <BlockStack gap="400">
        {error ? <Banner tone="critical" title={t('state.actionFailed')}><Text as="p">{error}</Text></Banner> : null}
        <dl className="df-facts">
          {facts.filter(([, value]) => value).map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        {waiting ? (
          <TextField
            label={t('platform.leads.answer')}
            helpText={t('platform.leads.answer.help')}
            value={answer}
            onChange={setAnswer}
            multiline={3}
            maxLength={PARTNER_LEAD_ANSWER_MAX}
            autoComplete="off"
            disabled={pending}
          />
        ) : null}
      </BlockStack>
    </Modal>
  );
}

export function PlatformLeads({ connection, countries }: {
  readonly connection: Connection<PlatformLeadDto>;
  readonly countries: Countries;
}) {
  const { t, state, filterChoices } = useOperatorList('partner.lead.status', PARTNER_LEAD_STATUSES);
  const locale = useLocale();
  const [open, setOpen] = useState<PlatformLeadDto | null>(null);

  return (
    <>
      <ListScreen<PlatformLeadDto>
        title={t('platform.leads.title')}
        resourceName={{ singular: t('partner.lead.one'), plural: t('partner.lead.many') }}
        connection={connection}
        views={[]}
        state={state}
        filterChoices={filterChoices}
        defaultSort={{ field: 'createdAt', direction: 'desc' }}
        columns={[
          {
            id: 'business',
            title: t('partner.lead.column.business'),
            lines: 'all',
            render: (row) => (
              <BlockStack gap="100">
                <Text as="span" fontWeight="medium" breakWord>{row.businessName ?? ''}</Text>
                <Text as="span" tone="subdued" variant="bodySm" breakWord>{row.email ?? ''}</Text>
              </BlockStack>
            ),
          },
          { id: 'kind', title: t('partner.lead.column.kind'), render: (row) => t(`partner.leads.kind.${row.kind}`) },
          { id: 'partner', title: t('platform.leads.partner'), lines: 'all', render: (row) => row.partnerName ?? '—' },
          {
            id: 'status',
            title: t('platform.column.status'),
            render: (row) => <Badge tone={LEAD_TONE[row.status]}>{t(`partner.lead.status.${row.status}`)}</Badge>,
          },
          {
            id: 'createdAt',
            title: t('partner.lead.column.sent'),
            sortable: true,
            render: (row) => formatMerchantDate(row.createdAt, locale) ?? '',
          },
          {
            id: 'action',
            title: t('platform.column.action'),
            render: (row) => (
              <Button
                size="slim"
                accessibilityLabel={t('platform.leads.open.named', { name: row.businessName ?? '' })}
                onClick={() => setOpen(row)}
              >
                {t(row.status === 'submitted' ? 'platform.leads.review' : 'platform.leads.open')}
              </Button>
            ),
          },
        ]}
      />
      {open ? <LeadDialog key={open.id} lead={open} countries={countries} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
