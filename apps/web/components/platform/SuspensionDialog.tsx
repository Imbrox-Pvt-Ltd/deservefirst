'use client';

/**
 * Web · components/platform/SuspensionDialog.tsx
 * Asks why, then suspends or reactivates one store or one person.
 *
 * One dialog for all four cases: they differ in their sentences and in nothing
 * else. The reason is required here for courtesy and by the API for real.
 * Layer: web.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Banner, BlockStack, Modal, Text, TextField, useTranslate } from '@deservefirst/ui';

import { setTenancySuspension, type SuspensionResult } from '../../app/actions/platform-tenancy';

export interface SuspensionTarget {
  readonly subject: 'stores' | 'users';
  readonly id: string;
  readonly name: string;
  readonly suspend: boolean;
}

/** The API's own ceiling; the field stops where the server would refuse. */
const REASON_MAX_LENGTH = 500;

export function SuspensionDialog({
  target,
  onClose,
}: {
  target: SuspensionTarget;
  onClose: () => void;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<Extract<SuspensionResult, { ok: false }> | null>(null);

  const copy = `platform.${target.subject}.${target.suspend ? 'suspend' : 'reactivate'}`;

  const submit = () =>
    startTransition(async () => {
      const result = await setTenancySuspension(target.subject, target.id, {
        suspend: target.suspend,
        reason,
      });
      if (!result.ok) {
        setFailure(result);
        return;
      }
      onClose();
      router.refresh();
    });

  return (
    <Modal
      open
      title={t(`${copy}.title`, { name: target.name })}
      onClose={onClose}
      destructive={target.suspend}
      primaryAction={{
        content: t(target.suspend ? 'platform.suspend' : 'platform.reactivate'),
        onAction: submit,
        loading: pending,
        disabled: pending || reason.trim() === '',
      }}
      secondaryAction={{ content: t('platform.cancel'), onAction: onClose, disabled: pending }}
    >
      <BlockStack gap="300">
        {failure ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{t(failure.message, failure.messageValues)}</Text>
          </Banner>
        ) : null}
        <Text as="p">{t(`${copy}.body`)}</Text>
        <TextField
          label={t('platform.reason')}
          helpText={t('platform.tenancy.reason.help')}
          value={reason}
          onChange={setReason}
          autoComplete="off"
          multiline={3}
          maxLength={REASON_MAX_LENGTH}
          required
        />
      </BlockStack>
    </Modal>
  );
}
