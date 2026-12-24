'use client';

/**
 * Web · components/partners/CreateStoreDialog.tsx
 * A name and an address for a new development store.
 *
 * What is wrong is said beside its field, in the dialog that has the field, and
 * the words stay when the server does not answer.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Banner, BlockStack, Modal, Text, TextField, useTranslate } from '@deservefirst/ui';

import { createDevelopmentStore } from '../../app/actions/partner-stores';
import { attempt } from '../../lib/content-attempt';
import { useFormWork } from '../platform/use-form-work';

export function CreateStoreDialog({
  partnerId,
  open,
  onClose,
}: {
  readonly partnerId: string;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [pending, work] = useFormWork((text) => setError({ text }));
  const ready = name.trim() !== '' && handle.trim() !== '' && !pending;

  const create = () => {
    if (!ready) return;
    setError(null);
    work(async () => {
      const result = await attempt(
        () => createDevelopmentStore(partnerId, { name: name.trim(), handle: handle.trim().toLowerCase() }),
        true,
      );
      if (!result.ok) {
        setError({ field: result.field, text: t(result.reason ?? 'state.actionFailed', result.params) });
        return;
      }
      setName('');
      setHandle('');
      onClose();
      router.refresh();
    });
  };
  const at = (field: string) => (error?.field === field ? error.text : undefined);

  return (
    <Modal
      open={open}
      title={t('partnerStores.dev.title')}
      onClose={() => {
        if (!pending) onClose();
      }}
      secondaryAction={{ content: t('partnerStores.dev.cancel'), disabled: pending, onAction: onClose }}
      primaryAction={{
        content: t('partnerStores.dev.action'),
        loading: pending,
        disabled: !ready,
        onAction: create,
      }}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          create();
        }}
      >
        <BlockStack gap="300">
          {error && !at('name') && !at('handle') ? <Banner tone="critical">{error.text}</Banner> : null}
          <Text as="p">{t('partnerStores.dev.body')}</Text>
          <TextField
            label={t('partnerStores.dev.name')}
            value={name}
            onChange={setName}
            autoComplete="off"
            disabled={pending}
            error={at('name')}
          />
          <TextField
            label={t('partnerStores.dev.address')}
            value={handle}
            onChange={setHandle}
            autoComplete="off"
            disabled={pending}
            error={at('handle')}
            helpText={t('partnerStores.dev.address.help')}
          />
          {/* Two fields and no button of their own: this is what Enter presses. */}
          <button type="submit" hidden />
        </BlockStack>
      </form>
    </Modal>
  );
}
