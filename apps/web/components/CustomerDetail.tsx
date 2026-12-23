'use client';

/**
 * Web · components/CustomerDetail.tsx
 * Consent is edited through its own control, not as a field on the form. That
 * mirrors the service: a consent change is legally meaningful, carries a
 * before/after, and must not be changeable by a generic save.
 * Layer: web.
 */

import { Badge, Banner, BlockStack, Button, Card, Checkbox, enumLabel, InlineStack, Text, TextField, useTranslate } from '@deservefirst/ui';
import { useState } from 'react';

import { DetailScreen, type DetailSection } from '@deservefirst/ui';

import { changeConsent, saveCustomer } from '../app/actions/customers';
import { formatMoney, type CustomerDto } from '../lib/types';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const CONSENT_TONE: Record<string, 'success' | 'attention' | undefined> = {
  subscribed: 'success',
  pending: 'attention',
  'not-subscribed': undefined,
  unknown: undefined,
};

export function CustomerDetail({ handle, customer }: { handle: string; customer: CustomerDto }) {
  const go = useGuardedPush();
  const t = useTranslate();
  const [saved, setSaved] = useState(customer);
  const [firstName, setFirstName] = useState(customer.firstName ?? '');
  const [lastName, setLastName] = useState(customer.lastName ?? '');
  const [phone, setPhone] = useState(customer.phone ?? '');
  const [taxExempt, setTaxExempt] = useState(customer.taxExempt);
  const [banner, setBanner] = useState<{ tone: 'critical' | 'warning' | 'success'; message: string } | null>(null);
  const [pending, startTransition] = useFormWork((message) => setBanner({ tone: 'critical', message }));

  const dirty =
    firstName !== (saved.firstName ?? '') ||
    lastName !== (saved.lastName ?? '') ||
    phone !== (saved.phone ?? '') ||
    taxExempt !== saved.taxExempt;
  useUnsavedChanges(dirty);

  const apply = (result: { ok: boolean; data?: CustomerDto; error?: string; conflict?: boolean }, message: string) => {
    if (result.ok && result.data) {
      setSaved(result.data);
      setBanner({ tone: 'success', message });
      return;
    }
    setBanner({
      tone: result.conflict ? 'warning' : 'critical',
      message: result.conflict
        ? t('state.staleWrite')
        : (result.error ?? t('state.actionFailed')),
    });
  };

  const sections: DetailSection[] = [
    {
      id: 'identity',
      content: (
        <BlockStack gap="300">
          <TextField label={t('customer.field.firstName')} autoComplete="off" value={firstName} onChange={setFirstName} />
          <TextField label={t('customer.field.lastName')} autoComplete="off" value={lastName} onChange={setLastName} />
          <TextField
            label={t('customer.field.email')}
            autoComplete="off"
            value={saved.email ?? ''}
            disabled
            helpText={t('customer.field.email.help')}
            onChange={() => {}}
          />
          <TextField label={t('customer.field.phone')} autoComplete="off" value={phone} onChange={setPhone} />
          <Checkbox label={t('customer.field.taxExempt')} checked={taxExempt} onChange={setTaxExempt} />
        </BlockStack>
      ),
    },
    {
      id: 'consent',
      title: t('customer.section.marketing'),
      content: (
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('customer.marketing.help')}
          </Text>

          <ConsentControl
            label={t('customer.field.email')}
            channel="email"
            state={saved.emailConsent}
            reachable={Boolean(saved.email)}
            busy={pending}
            onChange={(to) =>
              startTransition(async () =>
                apply(
                  await changeConsent(handle, saved.id, 'email', to, saved.version),
                  t('customer.consent.set', {
                    channel: t('customer.field.email'),
                    state: enumLabel(t, 'customers.consent', to),
                  }),
                ),
              )
            }
          />

          <ConsentControl
            label={t('customer.consent.sms')}
            channel="sms"
            state={saved.smsConsent}
            reachable={Boolean(saved.phone)}
            busy={pending}
            onChange={(to) =>
              startTransition(async () =>
                apply(
                  await changeConsent(handle, saved.id, 'sms', to, saved.version),
                  t('customer.consent.set', {
                    channel: t('customer.consent.sms'),
                    state: enumLabel(t, 'customers.consent', to),
                  }),
                ),
              )
            }
          />
        </BlockStack>
      ),
    },
    {
      id: 'summary',
      title: t('customer.section.activity'),
      placement: 'aside',
      content: (
        <BlockStack gap="200">
          <InlineStack align="space-between">
            <Text as="span" tone="subdued">{t('nav.store.requests')}</Text>
            <Text as="span">{saved.ordersCount}</Text>
          </InlineStack>
          <InlineStack align="space-between">
            <Text as="span" tone="subdued">{t('customers.column.spent')}</Text>
            <Text as="span">{formatMoney(saved.totalSpent)}</Text>
          </InlineStack>
          <InlineStack align="space-between">
            <Text as="span" tone="subdued">{t('customer.activity.account')}</Text>
            {/* `customers.status.*` already held all four of this union's
                values in both catalogues and this badge printed the wire's
                word anyway (**B82-019**). */}
            <Badge>{t(`customers.status.${saved.state}`)}</Badge>
          </InlineStack>
        </BlockStack>
      ),
    },
  ];

  return (
    <DetailScreen
      title={saved.displayName}
      subtitle={saved.email ?? saved.phone ?? t('customers.noContact')}
      backAction={{ onAction: () => go(`/store/${handle}/customers`) }}
      sections={sections}
      dirty={dirty}
      saving={pending}
      onSave={() =>
        startTransition(async () =>
          apply(
            await saveCustomer(handle, {
              id: saved.id,
              version: saved.version,
              firstName: firstName || null,
              lastName: lastName || null,
              phone: phone || null,
              taxExempt,
            }),
            t('state.saved'),
          ),
        )
      }
      onDiscard={() => {
        setFirstName(saved.firstName ?? '');
        setLastName(saved.lastName ?? '');
        setPhone(saved.phone ?? '');
        setTaxExempt(saved.taxExempt);
        setBanner(null);
      }}
      slotContent={{
        header: banner ? (
          <Banner tone={banner.tone} onDismiss={() => setBanner(null)}>
            <p>{banner.message}</p>
          </Banner>
        ) : null,
      }}
    />
  );
}

function ConsentControl({
  label,
  channel,
  state,
  reachable,
  busy,
  onChange,
}: {
  label: string;
  channel: 'email' | 'sms';
  state: string;
  reachable: boolean;
  busy: boolean;
  onChange(to: string): void;
}) {
  const t = useTranslate();
  return (
    <Card>
      <BlockStack gap="200">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="span" variant="bodyMd" fontWeight="semibold">{label}</Text>
          {/* The wire sends `not-subscribed`; `enumLabel` is what turns that
              into the catalogue's `notSubscribed`, the same conversion the
              list filter already uses (**B82-019**). */}
          <Badge tone={CONSENT_TONE[state]}>{enumLabel(t, 'customers.consent', state)}</Badge>
        </InlineStack>

        {!reachable && (
          <Text as="p" tone="subdued" variant="bodySm">
            {channel === 'email'
              ? t('customer.consent.unreachable.email')
              : t('customer.consent.unreachable.sms')}
          </Text>
        )}

        <InlineStack gap="200">
          <Button
            disabled={busy || !reachable || state === 'subscribed'}
            onClick={() => onChange('subscribed')}
          >
            {t('customer.consent.subscribe')}
          </Button>
          <Button
            disabled={busy || state === 'not-subscribed'}
            onClick={() => onChange('not-subscribed')}
          >
            {t('customer.consent.unsubscribe')}
          </Button>
        </InlineStack>
      </BlockStack>
    </Card>
  );
}
