'use client';

/**
 * Web · components/PartnerTeam.tsx
 * Who works at the agency, and what their seat is worth.
 *
 * The role a person holds here decides what they can do in EVERY client store,
 * capped by what each merchant granted — so this list is the blast radius of a
 * mis-set role, not a directory. The screen says so, because the alternative is
 * finding out through a client.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  IndexTable,
  InlineStack,
  Modal,
  Page,
  Text,
  useTranslate,
} from '@deservefirst/ui';

import { removeStaff } from '../app/actions/partners';
import type { PartnerStaffDto } from '../lib/types';
import { useFormWork } from './platform/use-form-work';
import { useRefusalFocus } from './use-refusal-focus';

/**
 * Keys, not sentences.
 *
 * This table sits outside the component where no translator exists, so holding
 * finished English here is exactly what would keep the screen English however
 * many `t()` calls the markup grew — the same trap the files library had.
 */
const ROLE_MEANS: Record<PartnerStaffDto['role'], string> = {
  owner: 'team.role.owner.means',
  admin: 'team.role.admin.means',
  member: 'team.role.member.means',
};

export interface PartnerTeamProps {
  readonly partnerId: string;
  readonly staff: readonly PartnerStaffDto[];
  /** Only an owner of the organization may change who works there. */
  readonly canManage: boolean;
}

export function PartnerTeam({ partnerId, staff, canManage }: PartnerTeamProps) {
  const t = useTranslate();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useFormWork(setError);
  const reason = useRefusalFocus(error, pending);
  /** Whom somebody asked to remove and has not confirmed. */
  const [leaving, setLeaving] = useState<PartnerStaffDto | null>(null);
  const named = (member: PartnerStaffDto) => member.name ?? member.email ?? member.userId;

  const remove = (member: PartnerStaffDto) => {
    setLeaving(null);
    setError(null);
    work(async () => {
      const result = await removeStaff(partnerId, member.id);
      if (result.ok) router.refresh();
      else setError(result.error ?? t('team.failed'));
    });
  };

  const listed = staff.filter((member) => member.status !== 'removed');

  return (
    <Page title={t('team.title')}>
    <BlockStack gap="400">
      {error ? (
        <div ref={reason} tabIndex={-1}>
          <Banner tone="critical" title={t('team.failed')}>
            <Text as="p">{error}</Text>
          </Banner>
        </div>
      ) : null}

      <Card padding="0">
        <IndexTable
          resourceName={{ singular: t('partner.list.person'), plural: t('partner.list.person.plural') }}
          itemCount={listed.length}
          selectable={false}
          headings={[
            { title: t('team.column.person') },
            { title: t('team.column.role') },
            { title: t('team.column.reach') },
            { title: '' },
          ]}
        >
          {listed.map((member, index) => (
            <IndexTable.Row id={member.id} key={member.id} position={index}>
              <IndexTable.Cell>
                <BlockStack gap="50">
                  <InlineStack gap="200" blockAlign="center">
                    {/* A name, then an address, and the id only when there is
                        neither — a team screen listing UUIDs cannot tell you
                        who is on your team, which is its entire job. */}
                    <Text as="span" fontWeight="medium">
                      {named(member)}
                    </Text>
                    {member.status === 'invited' ? <Badge tone="warning">{t('team.invited')}</Badge> : null}
                  </InlineStack>
                  {member.name && member.email ? (
                    <Text as="span" variant="bodySm" tone="subdued">
                      {member.email}
                    </Text>
                  ) : null}
                </BlockStack>
              </IndexTable.Cell>
              <IndexTable.Cell>
                <Text as="span">{t(`team.role.${member.role}`)}</Text>
              </IndexTable.Cell>
              <IndexTable.Cell>
                <Text as="span" tone="subdued">
                  {t(ROLE_MEANS[member.role])}
                </Text>
              </IndexTable.Cell>
              <IndexTable.Cell>
                {member.role === 'owner' ? (
                  // Not a missing button: the owner is transferred, never
                  // removed, and saying so beats a button that always fails.
                  <Text as="span" tone="subdued" variant="bodySm">
                    {t('team.owner.transfer')}
                  </Text>
                ) : !canManage ? null : (
                  <Button
                    variant="tertiary"
                    tone="critical"
                    disabled={pending}
                    onClick={() => setLeaving(member)}
                  >
                    {t('team.remove')}
                  </Button>
                )}
              </IndexTable.Cell>
            </IndexTable.Row>
          ))}
        </IndexTable>
      </Card>

      <Card>
        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            {t('team.add.title')}
          </Text>
          <Text as="p" tone="subdued">
            {t('team.add.help')}
          </Text>
        </BlockStack>
      </Card>
    </BlockStack>
    <Modal
      open={leaving !== null}
      destructive
      title={t('team.remove.title', { name: leaving ? named(leaving) : '' })}
      onClose={() => setLeaving(null)}
      secondaryAction={{ content: t('team.remove.cancel'), onAction: () => setLeaving(null) }}
      primaryAction={{
        content: t('team.remove'),
        onAction: () => {
          if (leaving) remove(leaving);
        },
      }}
    >
      <Text as="p">{t('team.remove.body')}</Text>
    </Modal>
    </Page>
  );
}
