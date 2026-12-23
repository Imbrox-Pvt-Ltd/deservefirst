'use client';

/**
 * Web · components/StaffSettings.tsx
 * Who can get into this store, and as what.
 *
 * The Users section showed partner access and nothing else — so the answer to
 * "who works here" was a list of agencies, and the staff the store actually has
 * were nowhere in the admin at all. The rows have existed since the auth module
 * was built; nothing read them.
 *
 * Somebody who manages staff gets the same people, form and rules as the
 * organisation's own screen. Anybody else who may read this section gets the
 * names, and no control that would only be refused.
 * Layer: web.
 */

import { Badge, BlockStack, enumLabel, InlineStack, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import type { StaffOverviewDto } from '../lib/staff-access';
import { StaffAccess } from './staff/StaffAccess';

export interface StaffMemberDto {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: string;
  readonly roles: readonly string[];
  readonly joinedAt: string | null;
}

export function StaffSettings({
  staff,
  overview,
  viewerId,
  locale,
  storeId,
}: {
  readonly staff: readonly StaffMemberDto[];
  /** Null for somebody who may not manage staff. */
  readonly overview: StaffOverviewDto | null;
  readonly viewerId: string;
  readonly locale: string;
  readonly storeId: string;
}) {
  const t = useTranslate();
  if (overview) return <StaffAccess overview={overview} viewerId={viewerId} locale={locale} storeId={storeId} />;

  return (
    <SettingsCard title={t('staff.title')}>
      <BlockStack gap="400">
        <Text as="p" tone="subdued" variant="bodySm">
          {t('staff.subtitle')}
        </Text>

        {staff.length === 0 ? (
          <Text as="p" tone="subdued">
            {t('staff.empty')}
          </Text>
        ) : (
          <BlockStack gap="300">
            {staff.map((member) => (
              <InlineStack key={member.userId} align="space-between" blockAlign="start" gap="300">
                <BlockStack gap="50">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="h3" variant="headingSm">
                      {member.name ?? member.email}
                    </Text>
                    {member.status === 'active' ? null : (
                      <Badge>{enumLabel(t, 'members.status', member.status)}</Badge>
                    )}
                  </InlineStack>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {member.email}
                  </Text>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/**
                      * Every role, not the first. A seat can hold more than one
                      * and naming only one misdescribes what they can do.
                      */}
                    {member.roles.length > 0 ? member.roles.join(' · ') : t('organization.users.noRole')}
                  </Text>
                </BlockStack>
              </InlineStack>
            ))}
          </BlockStack>
        )}
      </BlockStack>
    </SettingsCard>
  );
}
