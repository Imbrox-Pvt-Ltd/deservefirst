'use client';

/**
 * Web · components/PartnerOverview.tsx
 * The partner's Home: where the tools are, what there is, and what was referred.
 *
 * Every link and figure here belongs to a module, and one that is switched off
 * takes its own along. Only the stores and the settings are always there.
 * Layer: web.
 */

import { BlockStack, Card, EmptyState, Icon, Link, Page, Text, useTranslate } from '@deservefirst/ui';
import { developerPaths, partnerPaths } from '@deservefirst/contracts';

import type { PartnerFiguresDto, PartnerLeadDto } from '../lib/partner-records';
import type { PartnerStoreDto } from '../lib/types';
import { LeadTable } from './partners/LeadTable';

export interface PartnerOverviewProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly stores: readonly PartnerStoreDto[];
  /** How many apps there are; null when there is no answer, or no module. */
  readonly apps: number | null;
  /** The modules known to be switched on. */
  readonly modules: readonly string[];
  /** Null when this seat may not read them, or they are switched off. */
  readonly figures: PartnerFiguresDto | null;
  /** The newest few leads; null when they could not be read. */
  readonly leads: readonly PartnerLeadDto[] | null;
  /** What this seat may open, as issued by the server. */
  readonly permissions: readonly string[];
}

export function PartnerOverview({ partnerId, partnerName, stores, apps, modules, figures: sales, leads, permissions }: PartnerOverviewProps) {
  const t = useTranslate();
  const built = stores.filter((entry) => entry.createdByPartner && entry.status !== 'revoked');
  const has = (moduleId: string, permission: string) => modules.includes(moduleId) && permissions.includes(permission);

  const tools = [
    { label: t('partner.overview.tool.stores'), url: developerPaths.stores(partnerId) },
    ...(modules.includes('apps') && modules.includes('developer')
      ? [{ label: t('partner.overview.tool.apps'), url: developerPaths.apps(partnerId) }]
      : []),
    { label: t('partner.overview.tool.settings'), url: partnerPaths.settings(partnerId) },
    ...(has('distribution', 'finance.read')
      ? [{ label: t('nav.partner.payouts'), url: partnerPaths.payouts(partnerId) }]
      : []),
    ...(has('catalogs', 'catalogs.read')
      ? [{ label: t('nav.developer.catalogs'), url: developerPaths.catalogs(partnerId) }]
      : []),
  ];
  const figures = [
    {
      label: t('partner.overview.built'),
      value: built.length,
      hint: t('partner.overview.hint.built'),
      url: developerPaths.stores(partnerId),
    },
    ...(apps === null || !modules.includes('developer')
      ? []
      : [{
          label: t('partner.overview.apps'),
          value: apps,
          hint: t('partner.overview.hint.apps'),
          url: developerPaths.apps(partnerId),
        }]),
    ...(sales
      ? [
          {
            label: t('partner.overview.referralsActive'),
            value: sales.referrals.active,
            hint: t('partner.overview.thisYear', { count: sales.referrals.thisYear }),
            url: partnerPaths.referralHistory(partnerId),
          },
          {
            label: t('partner.overview.leadsTotal'),
            value: sales.leads.total,
            hint: t('partner.overview.thisYear', { count: sales.leads.thisYear }),
            url: partnerPaths.leads(partnerId),
          },
        ]
      : []),
  ];

  return (
    <Page narrowWidth windowTitle={t('nav.partner.overview')}>
      {/* No heading is drawn here. The name says which organization this is: a
          real one comes back from `t()` unchanged, a stand-in is a key. */}
      <h1 className="df-visually-hidden">{t(partnerName)}</h1>
      <BlockStack gap="600">
        <section className="dfp-tools" aria-labelledby="partner-tools">
          <Icon name="info" size={20} />
          <div>
            <h2 id="partner-tools">{t('partner.overview.tools.title')}</h2>
            <p>{t('partner.overview.tools.body')}</p>
            <ul>
              {tools.map(({ label, url }) => (
                <li key={url}><Link url={url}>{label}</Link></li>
              ))}
            </ul>
          </div>
        </section>

        <BlockStack gap="300">
          <Text as="h2" variant="headingLg">{t('partner.overview.business')}</Text>
          <Card padding="0">
            <div className="dfp-figures">
              {figures.map((figure) => (
                <div key={figure.url}>
                  <Text as="h3" variant="bodySm" tone="subdued">{figure.label}</Text>
                  <Link url={figure.url} removeUnderline>
                    <Text as="span" variant="headingLg">{String(figure.value)}</Text>
                  </Link>
                  <Text as="p" variant="bodySm" tone="subdued">{figure.hint}</Text>
                </div>
              ))}
            </div>
          </Card>
        </BlockStack>

        {leads && has('distribution', 'referrals.read') ? (
          <BlockStack gap="300">
            <Text as="h2" variant="headingLg">{t('partner.overview.leads')}</Text>
            <Card padding="0">
              {leads.length > 0 ? <LeadTable leads={leads} /> : (
                <EmptyState
                  art="inbox"
                  heading={t('partner.leads.empty')}
                  description={t('partner.leads.empty.body')}
                  action={{ label: t('nav.partner.leads'), url: partnerPaths.leads(partnerId) }}
                />
              )}
            </Card>
          </BlockStack>
        ) : null}
      </BlockStack>
    </Page>
  );
}
