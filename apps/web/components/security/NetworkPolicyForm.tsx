'use client';

/**
 * Web · components/security/NetworkPolicyForm.tsx
 * One policy: its addresses, and whose requests it judges.
 *
 * The API refuses rules that would shut out whoever saves them. The form shows
 * the address it goes by, so that is seldom needed.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Banner, BlockStack, Button, Checkbox, ContextualSaveBar, InlineStack, Modal, Select, SettingsCard, Text, TextField,
  toast, useTranslate,
} from '@deservefirst/ui';

import {
  addNetworkPolicy, removeNetworkPolicy, saveNetworkPolicy, type SecurityResult,
} from '../../app/actions/organization-security';
import {
  addressLines, policyPath, type NetworkPolicyDto, type PolicyAudience, type SecurityPlaces,
} from '../../lib/organization-security';
import { useGuardedPush, useUnsavedChanges } from '../platform/UnsavedGuard';
import { useFormWork } from '../platform/use-form-work';

const AUDIENCES: readonly PolicyAudience[] = ['apps', 'people', 'everyone'];
const JUDGED: Readonly<Record<PolicyAudience, string>> = {
  apps: 'network.appliesTo.apps.help',
  people: 'network.appliesTo.people.help',
  everyone: 'network.appliesTo.everyone.help',
};

const formOf = (policy: NetworkPolicyDto | null, addressesKnown: boolean) => ({
  name: policy?.name ?? '',
  appliesTo: policy?.appliesTo ?? ('apps' as PolicyAudience),
  addresses: policy?.addresses.join('\n') ?? '',
  enabled: policy?.enabled ?? addressesKnown,
});

export function NetworkPolicyForm({ policy, address, addressesKnown, places }: {
  readonly policy: NetworkPolicyDto | null;
  readonly address: string | null;
  readonly addressesKnown: boolean;
  readonly places: SecurityPlaces;
}) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const saved = formOf(policy, addressesKnown);
  const [form, setForm] = useState(saved);
  const [refused, setRefused] = useState<SecurityResult | null>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));
  const put = (change: Partial<typeof form>) => setForm((now) => ({ ...now, ...change }));
  const dirty = !leaving && (Object.keys(saved) as (keyof typeof saved)[]).some((key) => form[key] !== saved[key]);
  useUnsavedChanges(dirty);

  const lines = addressLines(form.addresses);
  const wrong = (field: string) => (refused?.field === field && refused.error ? t(refused.error, refused.params) : undefined);
  const beside = ['name', 'addresses', 'appliesTo'].includes(refused?.field ?? '');

  const save = () => {
    if (!dirty || pending) return;
    run(async () => {
      setRefused(null);
      const sent = { ...form, addresses: lines };
      const result = policy
        ? await saveNetworkPolicy(places.organizationId, policy.id, sent, policy.version)
        : await addNetworkPolicy(places.organizationId, sent);
      if (!result.ok) return setRefused(result);
      toast(t('state.saved'));
      if (policy) return router.refresh();
      setLeaving(true);
      router.replace(result.id ? policyPath(places, result.id) : places.policies);
    });
  };

  const remove = () =>
    run(async () => {
      if (!policy) return;
      setRefused(null);
      const result = await removeNetworkPolicy(places.organizationId, policy.id).finally(() => setAsking(false));
      if (!result.ok) return setRefused({ ...result, field: undefined });
      setLeaving(true);
      toast(t('network.removed'));
      router.replace(places.policies);
    });

  return (
    <BlockStack gap="600">
      {dirty ? (
        <ContextualSaveBar
          saveAction={{ onAction: save, formId: 'network-policy', loading: pending, disabled: pending }}
          discardAction={{ onAction: () => (policy ? (setForm(saved), setRefused(null)) : go(places.policies)) }}
        />
      ) : null}
      {refused?.error && !beside ? (
        <div role="alert"><Banner tone="critical" title={t('state.saveFailed')}>{t(refused.error, refused.params)}</Banner></div>
      ) : null}
      {addressesKnown ? null : <Banner tone="warning">{t('network.error.addressesUnknown')}</Banner>}

      <form id="network-policy" noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
        <SettingsCard>
          <TextField
            label={t('network.name')} value={form.name} maxLength={100} autoComplete="off" disabled={pending}
            error={wrong('name')} onChange={(name) => put({ name })}
          />
          <Select
            label={t('network.appliesTo')} value={form.appliesTo} disabled={pending} error={wrong('appliesTo')}
            helpText={t(JUDGED[form.appliesTo])}
            options={AUDIENCES.map((value) => ({ value, label: t(`network.appliesTo.${value}`) }))}
            onChange={(value) => put({ appliesTo: value as PolicyAudience })}
          />
          <TextField
            label={t('network.addresses')} helpText={t('network.addresses.help')} value={form.addresses} multiline={5}
            monospaced autoComplete="off" disabled={pending} error={wrong('addresses')}
            onChange={(addresses) => put({ addresses })}
          />
          {address && addressesKnown ? (
            <InlineStack gap="200" blockAlign="center">
              <Text as="span" tone="subdued">{t('network.yours', { address })}</Text>
              {lines.includes(address) ? null : (
                <Button size="slim" disabled={pending} onClick={() => put({ addresses: [...lines, address].join('\n') })}>
                  {t('network.yours.add')}
                </Button>
              )}
            </InlineStack>
          ) : null}
          <Checkbox
            label={t('network.enabled')} helpText={t('network.enabled.help')} checked={form.enabled}
            disabled={pending || (!addressesKnown && !form.enabled)} onChange={(enabled) => put({ enabled })}
          />
        </SettingsCard>
      </form>

      {policy ? (
        <div><Button tone="critical" disabled={pending} onClick={() => setAsking(true)}>{t('network.remove')}</Button></div>
      ) : null}
      <Modal
        open={asking}
        destructive
        title={t('network.remove.title', { name: policy?.name ?? '' })}
        onClose={() => setAsking(false)}
        primaryAction={{ content: t('network.remove'), loading: pending, disabled: pending, onAction: remove }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(false) }}
      >
        {t('network.remove.body')}
      </Modal>
    </BlockStack>
  );
}
