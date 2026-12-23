'use client';

/**
 * Web · components/CompanyDetail.tsx
 * A company: who it is, where it buys from and on what terms, and which people
 * may act for it.
 *
 * Contacts show the person's name and link to their own customer record, because
 * that is what a contact IS — a relationship, not a copy. Removing one here ends
 * the relationship and leaves the person exactly as they were.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, enumLabel, InlineStack, Page, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { saveCompanyContacts, saveCompanyLocations, setCompanyStatus } from '../app/actions/companies';
import type { CompanyContactDto, CompanyDto, CompanyLocationDto, CustomerDto } from '../lib/types';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const TERMS = [
  { labelKey: 'company.terms.dueOnReceipt', value: 'due-on-receipt' },
  { labelKey: 'company.terms.net15', value: 'net-15' },
  { labelKey: 'company.terms.net30', value: 'net-30' },
  { labelKey: 'company.terms.net60', value: 'net-60' },
  { labelKey: 'company.terms.prepaid', value: 'prepaid' },
];

const ROLES = [
  { labelKey: 'company.role.ordering', value: 'ordering' },
  { labelKey: 'company.role.viewing', value: 'viewing' },
  { labelKey: 'company.role.admin', value: 'admin' },
];

const STATUS_TONE = { active: 'success', 'on-hold': 'attention', closed: undefined } as const;

export interface CompanyDetailProps {
  readonly handle: string;
  readonly company: CompanyDto;
  /** Everyone who could be made a contact. */
  readonly customers: readonly CustomerDto[];
}

export function CompanyDetail({ handle, company, customers }: CompanyDetailProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const [locations, setLocations] = useState<CompanyLocationDto[]>([...company.locations]);
  const [contacts, setContacts] = useState<CompanyContactDto[]>([...company.contacts]);
  const [error, setError] = useState<string | null>(null);
  const t = useTranslate();
  const [pending, startTransition] = useFormWork(setError);

  const nameOf = (customerId: string) =>
    customers.find((customer) => customer.id === customerId)?.displayName ?? customerId;

  const report = (result: { ok: boolean; error?: string }) => {
    if (result.ok) {
      setError(null);
      router.refresh();
    } else {
      setError(result.error ?? t('state.saveFailed'));
    }
  };

  const run = (work: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => report(await work()));

  const locationsDirty = JSON.stringify(locations) !== JSON.stringify(company.locations);
  const contactsDirty = JSON.stringify(contacts) !== JSON.stringify(company.contacts);
  useUnsavedChanges(locationsDirty || contactsDirty);

  return (
    <Page
      title={company.name}
      // `on-hold` carries a hyphen and a catalogue key may not, so the lookup
      // goes through `enumLabel` (**B82-019**).
      titleMetadata={
        <Badge tone={STATUS_TONE[company.status]}>
          {enumLabel(t, 'companies.status', company.status)}
        </Badge>
      }
      subtitle={
        company.externalId ? t('company.theirReference', { reference: company.externalId }) : undefined
      }
      backAction={{ content: t('nav.store.companies'), onAction: () => go(`/store/${handle}/companies`) }}
      secondaryActions={
        company.status === 'closed'
          ? []
          : [
              {
                content: company.status === 'active' ? t('company.hold') : t('company.resume'),
                onAction: () =>
                  run(() =>
                    setCompanyStatus(
                      handle,
                      company.id,
                      company.version,
                      company.status === 'active' ? 'on-hold' : 'active',
                    ),
                  ),
              },
              {
                content: t('company.close'),
                destructive: true,
                onAction: () => run(() => setCompanyStatus(handle, company.id, company.version, 'closed')),
              },
            ]
      }
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.saveFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {company.status === 'on-hold' ? (
          <Banner tone="warning" title={t('banner.company.onHold')}>
            <Text as="p">{t('company.onHold.body')}</Text>
          </Banner>
        ) : null}

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <InlineStack align="space-between" blockAlign="center">
              <BlockStack gap="50">
                <Text as="h2" variant="headingSm">{t('companies.column.locations')}</Text>
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('company.locations.help')}
                </Text>
              </BlockStack>
              <InlineStack gap="200">
                {locationsDirty ? (
                  <Button
                    size="slim"
                    variant="primary"
                    loading={pending}
                    onClick={() => run(() => saveCompanyLocations(handle, company.id, company.version, locations))}
                  >
                    {t('company.locations.save')}
                  </Button>
                ) : null}
                <Button
                  size="slim"
                  disabled={pending}
                  onClick={() =>
                    setLocations((current) => [
                      ...current,
                      {
                        id: `new-${current.length + 1}`,
                        name: '',
                        addressLine1: null,
                        city: null,
                        countryCode: 'US',
                        paymentTerms: 'due-on-receipt',
                        creditLimitMinor: null,
                        isDefault: current.length === 0,
                      },
                    ])
                  }
                >
                  {t('company.locations.add')}
                </Button>
              </InlineStack>
            </InlineStack>
          </Box>

          {locations.map((location, index) => (
            <Box key={location.id} padding="400" borderBlockEndWidth="025" borderColor="border">
              <BlockStack gap="300">
                <InlineStack gap="300" blockAlign="end" wrap={false}>
                  <Box minWidth="220px">
                    <TextField
                      label={t('locations.field.name')}
                      value={location.name}
                      autoComplete="off"
                      disabled={pending}
                      onChange={(value) =>
                        setLocations((c) => c.map((l, at) => (at === index ? { ...l, name: value } : l)))
                      }
                    />
                  </Box>
                  <Box minWidth="110px">
                    <TextField
                      label={t('locations.field.country')}
                      value={location.countryCode}
                      autoComplete="off"
                      maxLength={2}
                      disabled={pending}
                      onChange={(value) =>
                        setLocations((c) =>
                          c.map((l, at) => (at === index ? { ...l, countryCode: value.toUpperCase() } : l)),
                        )
                      }
                    />
                  </Box>
                  <Box minWidth="180px">
                    <Select
                      label={t('company.field.paymentTerms')}
                      options={TERMS.map((entry) => ({ label: t(entry.labelKey), value: entry.value }))}
                      value={location.paymentTerms}
                      disabled={pending}
                      onChange={(value) =>
                        setLocations((c) =>
                          c.map((l, at) => (at === index ? { ...l, paymentTerms: value as never } : l)),
                        )
                      }
                    />
                  </Box>
                </InlineStack>

                <InlineStack gap="300" blockAlign="center">
                  <Button
                    size="slim"
                    disabled={pending || location.isDefault}
                    onClick={() =>
                      // Exactly one default, always: setting one clears the rest
                      // rather than leaving the aggregate to refuse the save.
                      setLocations((c) => c.map((l, at) => ({ ...l, isDefault: at === index })))
                    }
                  >
                    {location.isDefault ? t('company.locations.default') : t('company.locations.makeDefault')}
                  </Button>
                  <Button
                    variant="tertiary"
                    tone="critical"
                    disabled={pending || locations.length === 1}
                    onClick={() => setLocations((c) => c.filter((_, at) => at !== index))}
                  >
                    {t('variants.remove')}
                  </Button>
                </InlineStack>
              </BlockStack>
            </Box>
          ))}
        </Card>

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingSm">{t('companies.column.contacts')}</Text>
              <InlineStack gap="200">
                {contactsDirty ? (
                  <Button
                    size="slim"
                    variant="primary"
                    loading={pending}
                    onClick={() => run(() => saveCompanyContacts(handle, company.id, company.version, contacts))}
                  >
                    {t('company.contacts.save')}
                  </Button>
                ) : null}
                <Button
                  size="slim"
                  disabled={pending || customers.length === 0}
                  onClick={() => {
                    const taken = new Set(contacts.map((contact) => contact.customerId));
                    const next = customers.find((customer) => !taken.has(customer.id));
                    if (!next) return;
                    setContacts((current) => [
                      ...current,
                      {
                        id: `new-${current.length + 1}`,
                        customerId: next.id,
                        role: 'viewing',
                        locationIds: [],
                        isPrimary: current.length === 0,
                      },
                    ]);
                  }}
                >
                  {t('company.contacts.add')}
                </Button>
              </InlineStack>
            </InlineStack>
          </Box>

          {contacts.length === 0 ? (
            <Box padding="500">
              <Text as="p" tone="subdued">{t('company.contacts.empty')}</Text>
            </Box>
          ) : (
            contacts.map((contact, index) => (
              <Box key={contact.id} padding="400" borderBlockEndWidth="025" borderColor="border">
                <InlineStack gap="300" blockAlign="end" wrap={false}>
                  <Box minWidth="240px">
                    <Select
                      label={t('company.field.person')}
                      options={customers.map((customer) => ({
                        label: customer.displayName,
                        value: customer.id,
                      }))}
                      value={contact.customerId}
                      disabled={pending}
                      onChange={(value) =>
                        setContacts((c) =>
                          c.map((x, at) => (at === index ? { ...x, customerId: value } : x)),
                        )
                      }
                    />
                  </Box>
                  <Box minWidth="180px">
                    <Select
                      label={t('team.field.role')}
                      options={ROLES.map((entry) => ({ label: t(entry.labelKey), value: entry.value }))}
                      value={contact.role}
                      disabled={pending}
                      onChange={(value) =>
                        setContacts((c) => c.map((x, at) => (at === index ? { ...x, role: value as never } : x)))
                      }
                    />
                  </Box>
                  <Button
                    variant="tertiary"
                    disabled={pending}
                    onClick={() =>
                      go(`/store/${handle}/customers/${contact.customerId}`)
                    }
                  >
                    {t('company.contacts.open', { name: nameOf(contact.customerId) })}
                  </Button>
                  <Button
                    variant="tertiary"
                    tone="critical"
                    disabled={pending}
                    onClick={() => setContacts((c) => c.filter((_, at) => at !== index))}
                  >
                    {t('variants.remove')}
                  </Button>
                </InlineStack>
              </Box>
            ))
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}
