'use client';

/**
 * Web · components/staff/PersonActions.tsx
 * What can be done about one person, beside the title of their page.
 *
 * Drawn only for somebody the reader may change; the API decides it again.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Banner, BlockStack, Menu, Modal, Text, toast, useTranslate } from '@deservefirst/ui';

import { endStaffSessions, removeStaff, sendPasswordLetter, type StaffResult } from '../../app/actions/staff';
import type { StaffPersonDto } from '../../lib/staff-access';
import { useFormWork } from '../platform/use-form-work';
import { PartnersLetIn } from './PartnersLetIn';

type Kind = 'signOut' | 'password' | 'remove';

const ACTS: Readonly<Record<Kind, (userId: string) => Promise<StaffResult>>> = {
  signOut: endStaffSessions,
  password: sendPasswordLetter,
  remove: removeStaff,
};

export function PersonActions({ person, listHref }: { readonly person: StaffPersonDto; readonly listHref: string }) {
  const t = useTranslate();
  const router = useRouter();
  const [asking, setAsking] = useState<Kind | null>(null);
  const [refused, setRefused] = useState<StaffResult | null>(null);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));
  const name = person.name ?? person.email;
  const ask = (kind: Kind) => () => {
    setRefused(null);
    setAsking(kind);
  };
  const words = (kind: Kind) => ({
    signOut: {
      action: t('staff.signOut'), title: t('staff.signOut.title', { name }), body: t('staff.signOut.body'),
      done: t('staff.signOut.done', { name }),
    },
    password: {
      action: t('staff.password'), title: t('staff.password.title', { name }),
      body: t('staff.password.body', { email: person.email }), done: t('staff.password.done', { email: person.email }),
    },
    remove: {
      action: t('organization.users.remove'),
      title: t('staff.actionFor', { action: t('organization.users.remove'), name }), body: t('staff.remove.body'),
      done: t('organization.users.removed.body', { name }),
    },
  })[kind];
  const open = asking && words(asking);

  const act = () =>
    run(async () => {
      if (!asking || !open) return;
      setRefused(null);
      const result = await ACTS[asking](person.userId);
      if (!result.ok) return setRefused(result);
      setAsking(null);
      toast(open.done);
      // Their page is gone with them.
      if (asking === 'remove') router.replace(listHref);
      else router.refresh();
    });

  return (
    <>
      <Menu
        label={t('staff.actions')}
        accessibilityLabel={t('staff.actionFor', { action: t('staff.actions'), name })}
        align="end"
        items={[
          { content: words('signOut').action, onAction: ask('signOut'), disabled: person.stores.length === 0 },
          { content: words('password').action, onAction: ask('password') },
          { content: words('remove').action, onAction: ask('remove'), destructive: true },
        ]}
      />
      <Modal
        open={open !== null}
        destructive={asking === 'remove'}
        title={open?.title ?? ''}
        onClose={() => setAsking(null)}
        primaryAction={{ content: open?.action ?? '', loading: pending, disabled: pending, onAction: act }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        <BlockStack gap="300">
          {refused?.error ? <Banner tone="critical">{t(refused.error, refused.params)}</Banner> : null}
          <Text as="p">{open?.body ?? ''}</Text>
          {asking === 'remove' ? <PartnersLetIn person={person} /> : null}
        </BlockStack>
      </Modal>
    </>
  );
}
