'use client';

/**
 * Web · components/partners/PartnerProgram.tsx
 * The organization as a partner: its partner id, the stores it opened for
 * clients, and the way into the partner area. Or the way to become one.
 * Layer: web.
 */

import { developerPaths, partnerPaths } from '@deservefirst/contracts';
import { BlockStack, Button, Card, EmptyState, InlineStack, Page, Text, themeMeta, useTranslate } from '@deservefirst/ui';

import type { PartnerFiguresDto } from '../../lib/partner-records';
import type { PartnerSummaryDto } from '../../lib/types';
import { CopyIcon } from '../CopyLink';

export function PartnerProgram({ partner, figures, hasOthers, backTo }: {
  /** Null while this organization has no partner account that this person works at. */
  readonly partner: PartnerSummaryDto | null;
  /** Null when this seat may not read them, or they are switched off. */
  readonly figures: PartnerFiguresDto | null;
  /** They work at a partner account that belongs to another organization, or to none yet. */
  readonly hasOthers: boolean;
  readonly backTo: string;
}) {
  const t = useTranslate();
  const title = t('org.program.title');
  const back = { content: t('organization.title'), url: backTo };

  if (!partner) {
    return (
      <Page title={title} backAction={back}>
        <Card padding="0">
          <EmptyState art="people" heading={t('org.program.none')} description={t('org.program.none.body', { brand: themeMeta.platformName })}>
            <InlineStack gap="200">
              <Button variant={hasOthers ? undefined : 'primary'} url="/partners/signup">{t('partner.picker.create')}</Button>
              {hasOthers ? <Button variant="primary" url="/partners">{t('org.program.others')}</Button> : null}
            </InlineStack>
          </EmptyState>
        </Card>
      </Page>
    );
  }

  const count = figures?.referrals.active ?? null;
  return (
    <Page title={title} backAction={back}>
      <BlockStack gap="400">
        <InlineStack gap="100" blockAlign="center">
          <Text as="p" tone="subdued" breakWord>{t('org.program.id', { id: partner.id })}</Text>
          <CopyIcon value={partner.id} label={t('org.program.copy')} />
        </InlineStack>
        <Card>
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">{t('org.program.stores')}</Text>
            <Text as="p" tone="subdued">{t('org.program.stores.body')}</Text>
            {count === null ? null : (
              <Text as="p">{count === 1 ? t('org.program.stores.one') : t('org.program.stores.many', { count })}</Text>
            )}
            <InlineStack gap="200">
              <Button variant="primary" url={developerPaths.stores(partner.id, 'client_transfer')}>{t('org.program.create')}</Button>
              {figures ? <Button url={partnerPaths.referralHistory(partner.id)}>{t('org.program.referrals')}</Button> : null}
            </InlineStack>
          </BlockStack>
        </Card>
        <Card>
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">{t('org.program.area', { name: partner.name })}</Text>
            <Text as="p" tone="subdued">{t('org.program.area.body')}</Text>
            <Button url={partnerPaths.root(partner.id)}>{t('org.program.open')}</Button>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
