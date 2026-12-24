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

import { Badge, enumLabel, SettingsCard, SettingsRow, SettingsRows, Text, useTranslate } from '@deservefirst/ui';

import { roleLabels, type RoleLabelDto, type StaffOverviewDto } from '../lib/staff-access';
import { StaffAccess } from './staff/StaffAccess';

export interface StaffMemberDto {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: string;
  readonly roleLabels: readonly RoleLabelDto[];
  readonly joinedAt: string | null;
}

export function StaffSettings({
  staff,
  overview,
  viewerId,
  storeId,
  adding = false,
  inviteHref,
}: {
  readonly staff: readonly StaffMemberDto[];
  /** Null for somebody who may not manage staff. */
  readonly overview: StaffOverviewDto | null;
  readonly viewerId: string;
  readonly storeId: string;
  /** The page that invites, instead of the list. */
  readonly adding?: boolean;
  readonly inviteHref?: string;
}) {
  const t = useTranslate();
  if (overview) {
    return (
      <StaffAccess
        overview={overview}
        viewerId={viewerId}
        storeId={storeId}
        part={adding ? 'invite' : 'people'}
        inviteHref={inviteHref}
      />
    );
  }

  return (
    <SettingsCard title={t('organization.users.title')} description={t('staff.subtitle')}>
      {staff.length === 0 ? (
        <Text as="p" tone="subdued">{t('staff.empty')}</Text>
      ) : (
        <SettingsRows>
          {staff.map((member) => (
            <SettingsRow
              key={member.userId}
              name={member.name ?? member.email}
              line={member.name ? member.email : undefined}
              end={
                <>
                  {member.status === 'active' ? null : <Badge>{enumLabel(t, 'members.status', member.status)}</Badge>}
                  {/* Every role, not the first: one of two would misdescribe what they can do. */}
                  <span>{roleLabels(t, member.roleLabels)}</span>
                </>
              }
            />
          ))}
        </SettingsRows>
      )}
    </SettingsCard>
  );
}
