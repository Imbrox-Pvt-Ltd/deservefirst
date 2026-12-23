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

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  IndexTable,
  InlineStack,
  Page,
  Select,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { inviteStaff, removeStaff } from '../app/actions/partners';
import type { PartnerStaffDto } from '../lib/types';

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
}

export function PartnerTeam({ partnerId, staff }: PartnerTeamProps) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? t('team.failed'));
        return;
      }
      setUserId('');
      router.refresh();
    });

  const listed = staff.filter((member) => member.status !== 'removed');

  return (
    <Page title={t('team.title')}>
    <BlockStack gap="400">
      {error ? (
        <Banner tone="critical" title={t('team.failed')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      <Card>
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
                      {member.name ?? member.email ?? member.userId}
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
                ) : (
                  <Button
                    variant="tertiary"
                    tone="critical"
                    disabled={pending}
                    onClick={() => run(() => removeStaff(partnerId, member.id))}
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
        <BlockStack form gap="300">
          <Text as="h2" variant="headingMd">
            {t('team.add.title')}
          </Text>
          <Text as="p" tone="subdued">
            {t('team.add.help')}
          </Text>
          <TextField
            label={t('team.field.userId')}
            value={userId}
            onChange={setUserId}
            autoComplete="off"
            helpText={t('team.field.userId.help')}
          />
          <Select
            label={t('team.field.role')}
            value={role}
            onChange={(value) => setRole(value as 'admin' | 'member')}
            options={[
              {
                value: 'member',
                label: `${t('team.role.member')} — ${t(ROLE_MEANS.member).toLowerCase()}`,
              },
              {
                value: 'admin',
                label: `${t('team.role.admin')} — ${t(ROLE_MEANS.admin).toLowerCase()}`,
              },
            ]}
          />
          <InlineStack>
            <Button
              submit
              variant="primary"
              disabled={pending || !userId.trim()}
              onClick={() => run(() => inviteStaff(partnerId, { userId: userId.trim(), role }))}
            >
              {t('team.add.action')}
            </Button>
          </InlineStack>
        </BlockStack>
      </Card>
    </BlockStack>
    </Page>
  );
}
