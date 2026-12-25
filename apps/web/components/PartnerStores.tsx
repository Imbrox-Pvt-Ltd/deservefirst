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

import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import {
  Badge,
  BlockStack,
  Button,
  EmptyState,
  IndexTable,
  InlineStack,
  Text,
  useTranslate,
} from '@deservefirst/ui';

import type { PartnerStoreDto } from '../lib/types';

const TONE = { active: 'success', pending: 'attention', paused: 'attention', revoked: 'critical' } as const;

export interface PartnerStoresProps {
  /** The partner's own stores, or those of their clients. */
  readonly own: boolean;
  readonly orgId: string;
  readonly stores: readonly PartnerStoreDto[];
  /** Handles of the stores this person can enter. */
  readonly open: readonly string[];
}

export function PartnerStores({ own, orgId, stores, open }: PartnerStoresProps) {
  const t = useTranslate();
  const router = useRouter();
  const opens = (entry: PartnerStoreDto) => entry.storeHandle !== null && open.includes(entry.storeHandle);
  const approvedOnly = (entry: PartnerStoreDto) => entry.status === 'active' && !entry.createdByPartner && !opens(entry);

  if (stores.length === 0) {
    return (
      <EmptyState
        heading={t(own ? 'partnerStores.empty.title.own' : 'partnerStores.empty.title')}
        description={t(own ? 'developer.stores.empty.dev' : 'developer.stores.empty.collaborations')}
      />
    );
  }

  return (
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
                <IndexTable.Cell asHeader>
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
                        onClick={() => router.push(developerPaths.storeLogin(orgId, entry.storeId))}
                      >
                        {t('partnerStores.open')}
                      </Button>
                    ) : null}
                  </InlineStack>
                </IndexTable.Cell>
              </IndexTable.Row>
            ))}
          </IndexTable>
  );
}
