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
 * Read-only, and it says so rather than offering an invite button that would
 * add a row nobody can sign in with.
 * Layer: web.
 */

import { Badge, BlockStack, enumLabel, InlineStack, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

export interface StaffMemberDto {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: string;
  readonly roles: readonly string[];
  readonly joinedAt: string | null;
}

export function StaffSettings({ staff }: { readonly staff: readonly StaffMemberDto[] }) {
  const t = useTranslate();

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
                    {/* Live, unlike the organisation screen's equivalent: the
                        staff repository has no status predicate, so a pending
                        or revoked seat really does reach this badge. */}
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
                    {member.roles.length > 0 ? member.roles.join(' · ') : 'No role at this store'}
                  </Text>
                </BlockStack>
              </InlineStack>
            ))}
          </BlockStack>
        )}

        <Text as="p" tone="subdued" variant="bodySm">
          Inviting and removing staff is not part of this install yet — an invitation needs an
          email and an acceptance, and half of that would add people who cannot sign in.
        </Text>
      </BlockStack>
    </SettingsCard>
  );
}
