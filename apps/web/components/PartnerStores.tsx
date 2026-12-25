'use client';

/**
 * Web · components/PartnerStores.tsx
 * The stores an agency built, and those it once asked to join.
 *
 * The table's job is to make the difference between a request and a grant
 * impossible to miss: a pending row is a message sent to somebody else, not
 * access. The same goes for an approval from before there was a limit: the
 * store has to give it again, and until then it opens nothing.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import { Badge, Button, IndexTable, Link, Text, useTranslate } from '@deservefirst/ui';

import type { PartnerStoreDto } from '../lib/types';

const TONE = { active: 'success', pending: 'attention', paused: 'attention', revoked: 'critical' } as const;

export interface PartnerStoresProps {
  readonly orgId: string;
  readonly stores: readonly PartnerStoreDto[];
  /** Handles of the stores this person can enter. */
  readonly open: readonly string[];
}

/** Two letters and one of four colours, the same ones for a store every time. */
function StoreTile({ name }: { readonly name: string }) {
  const hue = [...name].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % 4;
  return <span className={`dfd-tile dfd-tile--${hue}`} aria-hidden="true">{name.trim().slice(0, 2).toUpperCase()}</span>;
}

export function PartnerStores({ orgId, stores, open }: PartnerStoresProps) {
  const t = useTranslate();
  const router = useRouter();
  const opens = (entry: PartnerStoreDto) => entry.storeHandle !== null && open.includes(entry.storeHandle);
  const approvedOnly = (entry: PartnerStoreDto) => entry.status === 'active' && !entry.createdByPartner && !entry.confirmed;
  const reach = (entry: PartnerStoreDto) => {
    if (entry.status === 'pending') return t('partnerStores.reach.none');
    if (entry.status === 'revoked') return entry.revokedReason ?? t('partnerStores.reach.removed');
    if (approvedOnly(entry)) return t('partnerStores.reach.notUsable');
    if (!opens(entry)) return t('partnerStores.reach.noSeat');
    if (entry.accessLevel === 'full') return t('partnerStores.reach.full');
    const count = entry.permissions.length;
    return t(count === 1 ? 'partnerStores.reach.one' : 'partnerStores.reach.many', { count });
  };

  return (
    <IndexTable
      resourceName={{ singular: t('partner.list.store'), plural: t('partner.list.store.plural') }}
      itemCount={stores.length}
      selectable={false}
      headings={[
        { title: t('partnerStores.column.store') },
        { title: t('partnerStores.column.type') },
        { title: t('partnerStores.column.access') },
        { title: t('partnerStores.column.reach') },
        { title: '' },
      ]}
    >
      {stores.map((entry, index) => {
        const enter = opens(entry) ? () => router.push(developerPaths.storeLogin(orgId, entry.storeId)) : undefined;
        const url = entry.storeName ? developerPaths.store(orgId, entry.storeId) : undefined;
        const name = entry.storeName ?? t('partnerStores.gone');
        return (
          <IndexTable.Row id={entry.id} key={entry.id} position={index} onClick={url ? () => router.push(url) : undefined}>
            <IndexTable.Cell asHeader>
              <span className="dfd-named">
                <StoreTile name={name} />
                <span>
                  {url ? <Link url={url} removeUnderline>{name}</Link> : <Text as="span" fontWeight="medium">{name}</Text>}
                  {entry.storeHandle ? <Text as="span" tone="subdued" variant="bodySm">{entry.storeHandle}</Text> : null}
                </span>
              </span>
            </IndexTable.Cell>
            <IndexTable.Cell>
              <Text as="span" tone="subdued">
                {t(entry.createdByPartner ? 'partnerStores.type.dev' : 'partnerStores.type.client')}
              </Text>
            </IndexTable.Cell>
            <IndexTable.Cell>
              <Badge tone={approvedOnly(entry) ? 'attention' : TONE[entry.status]}>
                {t(approvedOnly(entry) ? 'partnerStores.status.notUsable' : `partnerStores.status.${entry.status}`)}
              </Badge>
            </IndexTable.Cell>
            <IndexTable.Cell>
              <Text as="span" tone="subdued">{reach(entry)}</Text>
            </IndexTable.Cell>
            <IndexTable.Cell alignment="end">
              {enter ? (
                // The row opens the store's page; this button goes into the store.
                <span onClick={(event) => event.stopPropagation()}>
                  <Button variant="tertiary" accessibilityLabel={t('partnerStores.open.named', { name })} onClick={enter}>
                    {t('partnerStores.open')}
                  </Button>
                </span>
              ) : null}
            </IndexTable.Cell>
          </IndexTable.Row>
        );
      })}
    </IndexTable>
  );
}
