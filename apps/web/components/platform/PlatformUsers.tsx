'use client';

/**
 * Web · components/platform/PlatformUsers.tsx
 * Every account on the platform, the stores it can open, and its off switch.
 *
 * Your own row has no switch: the API refuses it, and a button that can only be
 * refused is not a control.
 * Layer: web.
 */

import { useState } from 'react';

import type { Connection } from '@deservefirst/contracts';
import { Badge, BlockStack, Button, InlineStack, Link, ListScreen, Text, enumLabel } from '@deservefirst/ui';

import type { PlatformUserDto, PlatformUserStatus } from '../../lib/platform-tenancy';
import type { SignupPolicy } from '../../lib/sign-in-methods';
import { SignupPolicyDialog } from './SignupPolicyDialog';
import { SuspensionDialog, type SuspensionTarget } from './SuspensionDialog';
import { useOperatorList } from './use-operator-list';

const TONE: Record<PlatformUserStatus, 'success' | 'critical' | undefined> = {
  active: 'success',
  invited: undefined,
  suspended: 'critical',
  closed: undefined,
};

export function PlatformUsers({
  connection,
  canManage,
  signupPolicy,
}: {
  connection: Connection<PlatformUserDto>;
  canManage: boolean;
  signupPolicy: SignupPolicy;
}) {
  const { t, state, filterChoices } = useOperatorList('platform.userStatus', [
    'active', 'invited', 'suspended', 'closed',
  ]);
  const [target, setTarget] = useState<SuspensionTarget | null>(null);
  const [choosing, setChoosing] = useState(false);

  const actionFor = (row: PlatformUserDto) => {
    if (row.isYou) return <Link url="/account">{t('platform.users.you')}</Link>;
    // Somebody only invited has no sign-in yet to stop or to give back.
    if (!canManage || row.status === 'closed' || row.status === 'invited') return '—';
    const suspend = row.status === 'active';
    return (
      <Button
        size="slim"
        tone={suspend ? 'critical' : undefined}
        accessibilityLabel={
          suspend
            ? t('platform.users.suspend.title', { name: row.email })
            : t('platform.users.reactivate.title', { name: row.email })
        }
        onClick={() => setTarget({ subject: 'users', id: row.id, name: row.email, suspend })}
      >
        {suspend ? t('platform.suspend') : t('platform.reactivate')}
      </Button>
    );
  };

  return (
    <>
      <ListScreen<PlatformUserDto>
        title={t('platform.users.title')}
        resourceName={{ singular: t('platform.users.singular'), plural: t('platform.users.plural') }}
        connection={connection}
        views={[]}
        state={state}
        filterChoices={filterChoices}
        defaultSort={{ field: 'createdAt', direction: 'desc' }}
        // The button is also where the present answer is read.
        secondaryActions={
          canManage
            ? [{ label: t(`platform.signup.now.${signupPolicy}`), onAction: () => setChoosing(true) }]
            : []
        }
        columns={[
          {
            id: 'email',
            title: t('platform.column.user'),
            sortable: true,
            lines: 'all',
            render: (row) => (
              <BlockStack gap="100">
                <InlineStack gap="200">
                  <Text as="span" fontWeight="medium">{row.email}</Text>
                  {row.isOperator ? <Badge tone="info">{t('platform.users.operator')}</Badge> : null}
                </InlineStack>
                {row.name ? <Text as="span" tone="subdued" variant="bodySm">{row.name}</Text> : null}
              </BlockStack>
            ),
          },
          {
            id: 'memberships',
            title: t('platform.column.stores'),
            render: (row) =>
              row.memberships.length === 0 ? '—' : (
                <BlockStack gap="100">
                  {row.memberships.map((entry) => (
                    <InlineStack gap="200" key={entry.storeId}>
                      <Link url={`/platform/stores/${entry.storeId}`}>{entry.storeName}</Link>
                      {entry.status === 'active' ? null : (
                        // Words, not a badge: on a phone a badge is taken for the state of the row.
                        <Text as="span" tone="subdued">{enumLabel(t, 'platform.membershipStatus', entry.status)}</Text>
                      )}
                    </InlineStack>
                  ))}
                </BlockStack>
              ),
          },
          {
            id: 'status',
            title: t('platform.column.status'),
            render: (row) => (
              <BlockStack gap="100">
                <div>
                  <Badge tone={TONE[row.status]}>{enumLabel(t, 'platform.userStatus', row.status)}</Badge>
                </div>
                {row.suspendedReason ? (
                  <Text as="span" tone="subdued" variant="bodySm">{row.suspendedReason}</Text>
                ) : null}
              </BlockStack>
            ),
          },
          {
            id: 'createdAt',
            title: t('platform.column.created'),
            sortable: true,
            render: (row) => row.createdAt,
          },
          { id: 'action', title: t('platform.column.action'), render: actionFor },
        ]}
      />
      {choosing ? <SignupPolicyDialog current={signupPolicy} onClose={() => setChoosing(false)} /> : null}
      {target ? <SuspensionDialog target={target} onClose={() => setTarget(null)} /> : null}
    </>
  );
}
