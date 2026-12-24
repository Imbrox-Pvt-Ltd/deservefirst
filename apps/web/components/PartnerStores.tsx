'use client';

/**
 * Web · components/PartnerStores.tsx
 * The stores an agency built, and those it once asked to join.
 *
 * The screen's job is to make the difference between a request and a grant
 * impossible to miss. A pending row is not access — it is a message sent to
 * somebody else, and the partner cannot move it along. Showing pending and
 * active as the same kind of row, distinguished only by a word, is how a
 * partner comes to believe they have access they do not have. The same goes for
 * a store that approved them: nothing reads that approval yet, so "Open" is
 * offered only for a store this person can really enter.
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
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { createDevStore } from '../app/actions/partners';
import type { PartnerStoreDto } from '../lib/types';

const TONE = { active: 'success', pending: 'attention', paused: 'attention', revoked: 'critical' } as const;

export interface PartnerStoresProps {
  readonly partnerId: string;
  /** The partner's own stores, or those of their clients. */
  readonly own: boolean;
  readonly stores: readonly PartnerStoreDto[];
  /** Handles of the stores this person can enter. */
  readonly open: readonly string[];
  /** Members may look; creating a store is an admin's call. */
  readonly canRequest: boolean;
}

export function PartnerStores({ partnerId, own, stores, open, canRequest }: PartnerStoresProps) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [devName, setDevName] = useState('');
  const [devHandle, setDevHandle] = useState('');
  const opens = (entry: PartnerStoreDto) => entry.storeHandle !== null && open.includes(entry.storeHandle);
  const approvedOnly = (entry: PartnerStoreDto) => entry.status === 'active' && !entry.createdByPartner && !opens(entry);

  return (
    <Page title={t(own ? 'partnerStores.title.own' : 'partnerStores.title')}>
    <BlockStack gap="400">
      {error ? (
        <Banner tone="critical" title={t('partnerStores.failed')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      <Card>
        {stores.length === 0 ? (
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">
              {t(own ? 'partnerStores.empty.title.own' : 'partnerStores.empty.title')}
            </Text>
            <Text as="p" tone="subdued">
              {t('partnerStores.empty.body')}
            </Text>
          </BlockStack>
        ) : (
          <IndexTable
            resourceName={{ singular: t('partner.list.store'), plural: t('partner.list.store.plural') }}
            itemCount={stores.length}
            selectable={false}
            headings={[
              { title: t('partnerStores.column.store') },
              { title: t('partnerStores.column.access') },
              { title: t('partnerStores.column.reach') },
              { title: '' },
            ]}
          >
            {stores.map((entry, index) => (
              <IndexTable.Row id={entry.id} key={entry.id} position={index}>
                <IndexTable.Cell>
                  <BlockStack gap="100">
                    <Text as="span" fontWeight="medium">
                      {entry.storeName ?? t('partnerStores.gone')}
                    </Text>
                    {entry.createdByPartner ? (
                      <Text as="span" tone="subdued" variant="bodySm">
                        {t('partnerStores.builtByYou')}
                      </Text>
                    ) : null}
                  </BlockStack>
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Badge tone={approvedOnly(entry) ? 'attention' : TONE[entry.status]}>
                    {t(approvedOnly(entry) ? 'partnerStores.status.notUsable' : `partnerStores.status.${entry.status}`)}
                  </Badge>
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Text as="span" tone={entry.status === 'active' && opens(entry) ? undefined : 'subdued'}>
                    {entry.status === 'pending'
                      ? t('partnerStores.reach.none')
                      : entry.status === 'revoked'
                        ? (entry.revokedReason ?? t('partnerStores.reach.removed'))
                        : approvedOnly(entry)
                          ? t('partnerStores.reach.notUsable')
                          : !opens(entry)
                            ? t('partnerStores.reach.noSeat')
                          : entry.accessLevel === 'full'
                            ? t('partnerStores.reach.full')
                            : t(entry.permissions.length === 1 ? 'partnerStores.reach.one' : 'partnerStores.reach.many', { count: entry.permissions.length, })}
                  </Text>
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <InlineStack gap="200">
                    {opens(entry) ? (
                      <Button
                        variant="tertiary"
                        onClick={() => router.push(`/enter/${entry.storeHandle}`)}
                      >
                        {t('partnerStores.open')}
                      </Button>
                    ) : null}
                  </InlineStack>
                </IndexTable.Cell>
              </IndexTable.Row>
            ))}
          </IndexTable>
        )}
      </Card>

      {canRequest ? (
        <Card>
          <BlockStack form gap="300">
            <Text as="h2" variant="headingMd">
              {t('partnerStores.dev.title')}
            </Text>
            <Text as="p" tone="subdued">
              {t('partnerStores.dev.body')}
            </Text>
            <TextField label={t('partnerStores.dev.name')} value={devName} onChange={setDevName} autoComplete="off" />
            <TextField
              label={t('partnerStores.dev.address')}
              value={devHandle}
              onChange={setDevHandle}
              autoComplete="off"
              helpText={t('partnerStores.dev.address.help')}
            />
            <InlineStack>
              <Button
                submit
                disabled={pending || !devName.trim() || !devHandle.trim()}
                onClick={() =>
                  startTransition(async () => {
                    setError(null);
                    const result = await createDevStore(partnerId, {
                      name: devName.trim(),
                      handle: devHandle.trim().toLowerCase(),
                    });
                    if (!result.ok) {
                      setError(result.error ?? t('state.actionFailed'));
                      return;
                    }
                    setDevName('');
                    setDevHandle('');
                    router.refresh();
                  })
                }
              >
                {t('partnerStores.dev.action')}
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>
      ) : null}

      <Card>
        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            {t('partnerStores.ask.title')}
          </Text>
          <Text as="p" tone="subdued">
            {t('partnerStores.ask.notOffered')}
          </Text>
        </BlockStack>
      </Card>
    </BlockStack>
    </Page>
  );
}
