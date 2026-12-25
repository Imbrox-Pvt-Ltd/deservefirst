'use client';

/**
 * Web · components/platform/LiftRulesDialog.tsx
 * Asks why, then switches off the security rules an organization has shut
 * itself out with. Its policies stay, for it to switch on again.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { Banner, BlockStack, Modal, Text, TextField, toast, useTranslate } from '@deservefirst/ui';

import { liftOrganizationRules, type SuspensionResult } from '../../app/actions/platform-tenancy';
import { useFormWork } from './use-form-work';

/** The API's own ceiling; the field stops where the server would refuse. */
const REASON_MAX_LENGTH = 500;

export function LiftRulesDialog({ storeId, organization, onClose }: {
  readonly storeId: string;
  readonly organization: string;
  onClose(): void;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<Extract<SuspensionResult, { ok: false }> | null>(null);
  const [pending, run] = useFormWork((message) => setFailure({ ok: false, message }));

  const submit = () =>
    run(async () => {
      const result = await liftOrganizationRules(storeId, reason);
      if (!result.ok) return setFailure(result);
      onClose();
      toast(t('platform.rules.lifted'));
      router.refresh();
    });

  return (
    <Modal
      open
      title={t('platform.rules.lift.title', { name: organization })}
      onClose={onClose}
      primaryAction={{
        content: t('platform.rules.lift'), onAction: submit, loading: pending, disabled: pending || reason.trim() === '',
      }}
      secondaryAction={{ content: t('platform.cancel'), onAction: onClose, disabled: pending }}
    >
      <BlockStack gap="300">
        {failure ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{t(failure.message, failure.messageValues)}</Text>
          </Banner>
        ) : null}
        <Text as="p">{t('platform.rules.lift.body')}</Text>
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
